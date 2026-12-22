import { createHash } from "node:crypto";
import {fields,roles,validatePlan} from "../../../packages/reconciliation-engine/src/datasets.js";

import {findMissingQrAllocations} from "../../../packages/reconciliation-engine/src/qrAllocation.js";

import {readCsv,registrationRows,paymentRows} from "./parseCsv.js";

export function prepareDatasets(uploads, plan) {
  if (!Array.isArray(plan) || plan.length !== uploads.length) {
    throw Error("Missing file configuration.");
  }

  const hashes = new Set();

  const files = uploads.map(({ buffer, hash, csv }, i) => {
    const digest = hash ?? createHash("sha256").update(buffer).digest("hex");
    if (hashes.has(digest)) throw Error("The same CSV was assigned twice.");
    hashes.add(digest);
    const { role, mapping, join } = plan[i] || {};
    return { role, mapping, join, ...(csv ?? readCsv(buffer)) };
  });
  validatePlan(files);

  const byRole = new Map(files.map(f => [f.role, f]));
  const root = byRole.get("registrations");

  const registrations = registrationRows(root, root.mapping);

  root.ids = registrations.map(row => row.registrationId);

  const known = new Set(root.ids);
  const counts = {};
  const related = new Map();

  function key(file, column, row, index) {
    const value = row[column]?.trim();

    if (!value) {throw Error(roles[file.role] +" has a blank " +column +" at row " +(index + 2));}
    return value;
  }

  function resolve(file) {
    if (file.ids) return;

    const { source, parent, target } = file.join;
    const dest = byRole.get(parent);

    resolve(dest);

    const lookup = new Map();

    dest.rows.forEach((row, i) => {
      const value = key(dest, target, row, i);
      const id = dest.ids[i];

      if (lookup.has(value) && lookup.get(value) !== id) {
        throw Error(
          roles[parent] +
          " column " +
          target +
          " points to multiple registrations for the same key."
        );
      }

      lookup.set(value, id);
    });

    let matched = 0;

    file.ids = file.rows.map((row, i) => {
      const value = key(file, source, row, i);
      const id = lookup.get(value);

      if (id) matched++;

      const explicit = file.mapping.registration_id;

      if (
        id &&
        explicit &&
        row[explicit]?.trim() &&
        row[explicit].trim() !== id
      ) {
        throw Error(
          roles[file.role] +
          " has a conflicting registration ID at row " +
          (i + 2)
        );
      }

      return id;
    });

    if (!matched) {
      throw Error(
        roles[file.role] +
        " has no matching keys in " +
        roles[parent] +
        ". Check the join columns."
      );
    }

    counts[file.role] = matched;
  }

  for (const file of files) {
    resolve(file);

    if (file === root || file.role === "payments") {
      continue;
    }

    file.rows.forEach((row, i) => {
      key(
        file,
        file.mapping[fields[file.role][0]],
        row,
        i
      );

      const id = file.ids[i];

      if (!id) return;

      if (!related.has(id)) {
        related.set(id, []);
      }

      const record = {
        role: roles[file.role]
      };

      for (const field of fields[file.role]) {
        if (file.mapping[field]) {
          record[field] = row[file.mapping[field]];
        }
      }

      related.get(id).push(record);
    });
  }

  const pay = byRole.get("payments");

  const ids = pay.ids.map((id, i) => {
    if (id) return id;

    const value = pay.rows[i][pay.join.source].trim();

    if (known.has(value)) {
      throw Error(
        "Unmatched payment key conflicts with a registration at row " +
        (i + 2)
      );
    }

    return value;
  });

  const payments = paymentRows(pay, pay.mapping, ids);

  // ==========================================
  // NEW: QR allocation reconciliation
  // ==========================================

  let qrExceptions = [];

  const ticketsFile = byRole.get("tickets");

  if (ticketsFile) {
    const qrColumn = ticketsFile.mapping.qr_code;

    if (!qrColumn) {
      throw Error(
        "Map the QR code column to check ticket allocations."
      );
    }

    // Convert ticket records into a normalized format.
    // Each ID comes from the resolved join, not
    // necessarily from a column in the ticket CSV.
    const normalizedTickets = ticketsFile.rows.map(
      (row, index) => ({
        registration_id: ticketsFile.ids[index] ?? "",
        qr_code: row[qrColumn] ?? "",
        sourceRow: index + 2
      })
    );

    // Reuse the matching rule we wrote and tested.
    qrExceptions = findMissingQrAllocations(
      registrations.map(registration => ({
        registration_id: registration.registrationId
      })),
      normalizedTickets
    );
  }

  return {registrations,payments,related,counts,qrExceptions};}
