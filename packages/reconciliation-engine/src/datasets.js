export const roles = {
  registrations: "Registrations",
  attendees: "Attendees",
  payments: "Payments",
  tickets: "Tickets/QRs",
  reference: "Reference Data"
};

export const fields = {
  registrations: ["registration_id", "amount_due", "attendee_id", "reference_id","name","email"],
  payments: ["transaction_id", "amount", "status", "registration_id", "attendee_id", "ticket_id","name","email"],
  attendees: ["attendee_id", "registration_id", "name", "email", "reference_id"],
  tickets: ["ticket_id", "registration_id", "attendee_id", "qr_code"],
  reference: ["reference_id", "registration_id", "label"]
};

const requiredCount = { registrations: 2, payments: 3, attendees: 1, tickets: 1, reference: 1 };
export function required(role, field) {
  return fields[role].slice(0, requiredCount[role]).includes(field);
}

const aliases = {
  registration_id: ["regno", "regid", "registrationnumber", "registrationno", "bookingref", "bookingid"],
  amount_due: ["registrationfee", "fee", "totaldue", "amount"],
  transaction_id: ["paymentid", "txnid", "transactionref"],
  amount: ["paid", "amountpaid", "paymentamount"],
  status: ["paymentstatus"],
  attendee_id: ["participantid", "attendeeno"],
  ticket_id: ["ticketno", "ticketnumber", "qr"],
  reference_id: ["refid", "code", "id"],
  name: ["fullname", "attendeename","payername","customername"],
  email: ["emailaddress","customeremail","payeremail","participantemail"],
};

export function suggest(role, headers) {
  const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return Object.fromEntries(fields[role].map(field => {
    const candidates = [normalize(field), ...(aliases[field] || [])];
    const matches = candidates.map(key => headers.find(h => normalize(h) === key));
    return [field, matches.find(Boolean) || ""];
  }));
}

export function validatePlan(files, joins = true) {
  if (files.length < 2 || files.length > 5) throw Error("Choose two to five CSV files.");
  const byRole = new Map(files.map(file => [file.role, file]));
  if (files.some(f => !Object.hasOwn(roles, f.role))) throw Error("Assign a role to every file.");
  if (byRole.size !== files.length) throw Error("Assign each role only once.");
  if (!byRole.has("registrations") || !byRole.has("payments")) {
    throw Error("Include Registrations and Payments.");
  }
  for (const { role, mapping, headers } of files) {
    const used = new Set();
    for (const field of fields[role]) {
      const column = mapping?.[field];
      if (!column && !required(role, field)) continue;
      if (!headers.includes(column)) throw Error(roles[role] + " needs a column for " + field);
      if (used.has(column)) throw Error(roles[role] + " uses " + column + " twice.");
      used.add(column);
    }
  }
  if (!joins) return;
  for (const file of files) {
    if (file.role === "registrations") continue;
    const { source, parent, target } = file.join || {};
    const dest = byRole.get(parent);
    if (!dest || !file.headers.includes(source) || !dest.headers.includes(target)) {
      throw Error("Complete the join for " + roles[file.role] + ".");
    }
    const mapped = (f, key) => fields[f.role].find(field => f.mapping[field] === key);
    const a = mapped(file, source);
    const b = mapped(dest, target);
    const invalid = ["amount", "amount_due", "status"];
    if (invalid.includes(a) || invalid.includes(b) || (a && b && a !== b && a !== "reference_id" && b !== "reference_id")) {
      throw Error("Incompatible join fields for " + roles[file.role] + ". Choose matching identifiers.");
    }
  }
  for (const file of files) {
    let node = file;
    const visited = new Set();
    while (node.role !== "registrations") {
      if (visited.has(node)) throw Error("Circular join. Every path must reach Registrations.");
      visited.add(node);
      node = byRole.get(node.join.parent);
    }
  }
}
