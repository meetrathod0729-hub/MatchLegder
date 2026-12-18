
import { parse } from "csv-parse/sync";

const registrationFields = ["registration_id", "amount_due"];
const paymentFields = [
  "registration_id",
  "transaction_id",
  "amount",
  "status"
];

export function readCsv(buffer) {
  let headers = [];

  const rows = parse(buffer, {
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
  });

  if (!headers.length || !rows.length) {
    throw new Error("CSV must contain headers and at least one record");
  }

  if (rows.length > 10000) {
    throw new Error("Maximum 10,000 records per file");
  }

  return { headers, rows };
}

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
      )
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
      status
    };
  });
}
