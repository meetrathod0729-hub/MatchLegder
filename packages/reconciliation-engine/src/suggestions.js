function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

function addToIndex(index, key, record) {
  if (!index.has(key)) {
    index.set(key, []);
  }

  index.get(key).push(record);
}

export function suggestPaymentMatches(registrations, payments) {
  if (!Array.isArray(registrations) || !Array.isArray(payments)) {
    throw new Error("Registrations and payments must be arrays");
  }

  // Step 1: Index registrations by email.
  const registrationsByEmail = new Map();
  const knownIds = new Set();
  const idCounts = new Map();

  for (const registration of registrations) {
    const id = registration.registrationId;
    knownIds.add(id);
    idCounts.set(id, (idCounts.get(id) || 0) + 1);

    const email = normalizeEmail(registration.email);

    if (!email) continue;

    addToIndex(registrationsByEmail, email, registration);
  }

  const suggestions = [];

  // Step 2: Look for unlinked successful payments.
  for (const payment of payments) {
    if (payment.status !== "SUCCESS") continue;

    // Already linked by exact ID? Leave it to the existing engine.
    if (knownIds.has(payment.registrationId)) continue;

    const email = normalizeEmail(payment.email);

    if (!email) continue;

    // Map lookup avoids scanning every registration.
    const candidates = registrationsByEmail.get(email) || [];

    // Step 3: Keep registrations with matching amounts.
    const matching = candidates.filter(registration =>
      registration.amountDuePaise === payment.amountPaise &&
      idCounts.get(registration.registrationId) === 1
    );

    // Ambiguous matches must not be automatically selected.
    if (matching.length !== 1) continue;

    const candidate = matching[0];

    suggestions.push({
      transactionId: payment.transactionId,
      originalRegistrationId: payment.registrationId,
      suggestedRegistrationId: candidate.registrationId,
      status: "SUGGESTED_MATCH",
      requiresReview: true,
      reasons: [
        "Email addresses match after normalization.",
        "Payment amount matches the amount due.",
        "Registration IDs differ and require investigation."
      ],
      suggestedAction:
        `Investigate whether transaction ${payment.transactionId} ` +
        `belongs to registration ${candidate.registrationId}.`
    });
  }

  return suggestions;
}
