import "../config/env.js";
import { parse as streamParser } from "csv-parse";
import { createHash } from "node:crypto";

import { parse } from "csv-parse/sync";

const registrationFields = ["registration_id", "amount_due"];
const paymentFields = [
  "registration_id",
  "transaction_id",
  "amount",
  "status"
];


export function limit(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw Error("Invalid " + name);
  return value;
}

export const fileBytes = limit("CSV_MAX_FILE_MIB", 64) * 1024 ** 2;
const maxRows = limit("CSV_MAX_ROWS", 300000);
const maxCells = limit("CSV_MAX_TOTAL_CELLS", 4000000);
const maxBytes = limit("CSV_MAX_TOTAL_MIB", 128) * 1024 ** 2;

function capacity(message) {
  return Object.assign(Error(message), { code: "CSV_LIMIT" });
}

export const uploadLimits = { fileBytes, maxBytes, maxRows, maxCells };

function csvReader(preview, budget) {
  let headers = [];
  let totalRows = 0;
  const rows = [];
  const options = {
    on_record(row) {
      totalRows++;
      if (totalRows > maxRows) throw capacity("Maximum " + maxRows + " rows per CSV.");
      budget.cells += headers.length;
      if (budget.cells > maxCells) throw capacity("Import exceeds " + maxCells + " cells across all files.");
      if (!preview || totalRows <= 5) rows.push(row);
      return null;
    },
    bom: true,
    skip_empty_lines: true,
    trim: true,
    max_record_size: 10000,
    columns: (rawHeaders) => {
      headers = rawHeaders.map((h) => h.trim());

      if (
        headers.some((h) => !h) ||
        new Set(headers).size !== headers.length
      ) {
        throw new Error("CSV contains empty or duplicate headers");
      }

      if (headers.includes("__proto__") || headers.length > 250) {
        throw Error("Unsupported header or more than 250 columns");
      }
      return headers;
    }
  };
  function finish() {
    if (!totalRows) throw Error("CSV must contain headers and at least one record");
    return preview ? { headers, totalRows, sampleRows: rows } : { headers, rows };
  }
  return { options, finish };
}

export function readCsv(buffer) {
  const reader = csvReader(false, { cells: 0 });
  parse(buffer, reader.options);
  return reader.finish();
}

// Parse multipart streams directly. Preview retains only the first five records.
export const csvStorage = {
  _handleFile(req, file, done) {
    const budget = req.csvBudget ??= { cells: 0, bytes: 0 };
    const reader = csvReader(req.route.path.endsWith("/preview"), budget);
    const hash = createHash("sha256");
    const parser = streamParser(reader.options);
    function count(chunk) {
      budget.bytes += chunk.length;
      if (budget.bytes > maxBytes) parser.destroy(capacity("Combined CSV upload exceeds " + maxBytes / 1024 ** 2 + " MiB."));
      else hash.update(chunk);
    }
    parser.once("error", error => {
      file.stream.unpipe(parser);
      file.stream.off("data", count);
      file.stream.resume();
      done(error);
    });
    parser.once("end", () => {
      let csv;
      try { csv = reader.finish(); } catch (error) { return done(error); }
      done(null, { csv, hash: hash.digest("hex") });
    });
    file.stream.on("data", count);
    file.stream.pipe(parser).resume();
  },
  _removeFile(req, file, done) {
    delete file.csv;
    done(null);
  }
};

function validateMapping(headers, mapping, fields) {
  const selected = {};

  for (const field of fields) {
    const source = mapping?.[field] ?? field;

    if (typeof source !== "string" || !headers.includes(source)) {
      throw new Error(`Missing or invalid mapping for ${field}`);
    }

    selected[field] = source;
  }

  if (new Set(Object.values(selected)).size !== fields.length) {
    throw new Error("Each target field must use a different CSV column");
  }

  return selected;
}

function toPaise(value, rowNumber) {
  const raw = String(value ?? "").trim();

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid amount at row ${rowNumber}`);
  }

  const [whole, decimal = ""] = raw.split(".");
  const amount = Number(whole) * 100 +
    Number(decimal.padEnd(2, "0"));

  if (!Number.isSafeInteger(amount)) {
    throw new Error(`Amount too large at row ${rowNumber}`);
  }

  return amount;
}

export function previewCsv(buffer) {
  const { headers, rows } = readCsv(buffer);

  return {
    headers,
    totalRows: rows.length,
    sampleRows: rows.slice(0, 5)
  };
}

export function parseRegistrations(buffer, mapping) {
  return registrationRows(readCsv(buffer), mapping);
}

export function registrationRows({ headers, rows }, mapping) {
  const fields = validateMapping(headers, mapping, registrationFields);

  return rows.map((row, index) => {
    const registrationId = row[fields.registration_id]?.trim();

    if (!registrationId) {
      throw new Error(`Missing registration ID at row ${index + 2}`);
    }

    return {
      registrationId,
      amountDuePaise: toPaise(
        row[fields.amount_due],
        index + 2
      ),
        name: mapping?.name
    ? String(row[mapping.name] ?? "").trim()
    : "",

  email: mapping?.email
    ? String(row[mapping.email] ?? "").trim()
        .toLowerCase()
    : ""
    };
  });
}

export function parsePayments(buffer, mapping) {
  return paymentRows(readCsv(buffer), mapping);
}

export function paymentRows({ headers, rows }, mapping, ids) {
  const fields = validateMapping(headers, mapping, ids ? paymentFields.slice(1) : paymentFields);

  return rows.map((row, index) => {
    const registrationId = ids ? ids[index] : row[fields.registration_id]?.trim();
    const transactionId = row[fields.transaction_id]?.trim();

    if (!registrationId || !transactionId) {
      throw new Error(`Missing identifier at row ${index + 2}`);
    }

    const status = String(
      row[fields.status] ?? ""
    ).trim().toUpperCase();

    if (!["SUCCESS", "FAILED", "PENDING"].includes(status)) {
      throw new Error(`Invalid payment status at row ${index + 2}`);
    }

    return {
      registrationId,
      transactionId,
      amountPaise: toPaise(row[fields.amount], index + 2),
      status,
      name: mapping?.name
  ? String(row[mapping.name] ?? "").trim()
  : "",

email: mapping?.email
  ? String(row[mapping.email] ?? "").trim()
      .toLowerCase()
  : ""
    };
  });
}
