
function clean(value) {
  return String(value ?? "").trim();
}

/**
 * Find registrations without an allocated QR code.
 *
 * This first version supports a direct join:
 * registration ID -> ticket booking reference.
 *
 * Both datasets must already be parsed into arrays.
 */
export function findMissingQrAllocations(
  registrations,
  tickets,
  {
    registrationKey = "registration_id",
    ticketKey = "registration_id",
    qrKey = "qr_code"
  } = {}
) {
  if (!Array.isArray(registrations) || !Array.isArray(tickets)) {
    throw new Error("Registrations and tickets must be arrays");
  }

  // Store all ticket records under their registration reference.
  const ticketsByRegistration = new Map();

  for (const ticket of tickets) {
    const id = clean(ticket[ticketKey]);

    if (!id) continue;

    if (!ticketsByRegistration.has(id)) {
      ticketsByRegistration.set(id, []);
    }

    ticketsByRegistration.get(id).push(ticket);
  }

  const exceptions = [];
  const seenRegistrations = new Set();

  // Compare each registration against its linked ticket records.
  for (const registration of registrations) {
    const id = clean(registration[registrationKey]);

    // A missing or duplicated registration ID needs its own
    // validation rule, not a potentially misleading QR result.
    if (!id || seenRegistrations.has(id)) continue;

    seenRegistrations.add(id);

    const linkedTickets = ticketsByRegistration.get(id) || [];

    const hasQr = linkedTickets.some(
      (ticket) => clean(ticket[qrKey]) !== ""
    );

    if (hasQr) continue;

    exceptions.push({
      registrationId: id,
      status: "QR_ALLOCATION_MISSING",
      reason:
        linkedTickets.length === 0
          ? "No linked ticket/QR allocation record was found."
          : "Linked ticket records have no allocated QR code.",
      evidence: {
        registrations: [registration],
        tickets: linkedTickets
      }
    });
  }

  return exceptions;
}
