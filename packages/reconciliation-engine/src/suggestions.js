  function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

function addToIndex(index, key, record) {
  if (!index.has(key)) {
    index.set(key, []);
  }

  index.get(key).push(record);
}

function increment(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

export function suggestPaymentMatches(registrations, payments) {
  if (!Array.isArray(registrations) || !Array.isArray(payments)) {
    throw new Error("Registrations and payments must be arrays");
  }

  const registrationsByEmail = new Map();
  const knownIds = new Set();
  const idCounts = new Map();

  // Index registrations for efficient candidate lookups.
  for (const registration of registrations) {
    const id = registration.registrationId;

    knownIds.add(id);
    increment(idCounts, id);

    const email = normalizeEmail(registration.email);

    if (email) {
      addToIndex(registrationsByEmail, email, registration);
    }
  }

  // Track transactions and registrations with confirmed payments.
  const transactionCounts = new Map();
  const alreadyPaidIds = new Set();

  for (const payment of payments) {
    increment(transactionCounts, payment.transactionId);

    if (
      payment.status === "SUCCESS" &&
      knownIds.has(payment.registrationId)
    ) {
      alreadyPaidIds.add(payment.registrationId);
    }
  }

  // Collect potential matches before deciding which are safe
  // enough to present as individual suggestions.
  const potentialMatches = [];
  const candidateCounts = new Map();

  for (const payment of payments) {
    if (payment.status !== "SUCCESS") continue;

    // Never interfere with existing exact-ID reconciliation.
    if (knownIds.has(payment.registrationId)) continue;

    const email = normalizeEmail(payment.email);
    if (!email) continue;

    const candidates = registrationsByEmail.get(email) || [];

    const matching = candidates.filter(registration =>
      registration.amountDuePaise === payment.amountPaise &&
      idCounts.get(registration.registrationId) === 1
    );

    // No arbitrary choice between different registrations.
    if (matching.length !== 1) continue;

    const candidate = matching[0];

    potentialMatches.push({ payment, candidate });

    increment(
      candidateCounts,
      candidate.registrationId
    );
  }

  const suggestions = [];

  for (const { payment, candidate } of potentialMatches) {
    // Safeguard 1: Duplicate transaction ID.
    if (transactionCounts.get(payment.transactionId) !== 1) {
      continue;
    }

    // Safeguard 2: Multiple payments targeting one registration.
    if (candidateCounts.get(candidate.registrationId) !== 1) {
      continue;
    }

    // Safeguard 3: Registration already has a successful payment.
    if (alreadyPaidIds.has(candidate.registrationId)) {
      continue;
    }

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
