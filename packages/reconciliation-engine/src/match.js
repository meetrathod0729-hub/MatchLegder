
function requireId(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} must be a non-empty string`);
  }

  return value.trim();
}

function requireAmount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be non-negative integer paise`);
  }

  return value;
}

function addToGroup(map, key, record) {
  if (!map.has(key)) {
    map.set(key, []);
  }

  map.get(key).push(record);
}

export function reconcile(registrations, payments) {
  if (!Array.isArray(registrations) || !Array.isArray(payments)) {
    throw new Error("Registrations and payments must be arrays");
  }

  const registrationMap = new Map();
  const paymentMap = new Map();
  const transactionCounts = new Map();

  // 1. Validate and index registrations
  for (const registration of registrations) {
    const id = requireId(
      registration.registrationId,
      "registrationId"
    );

    requireAmount(
      registration.amountDuePaise,
      "amountDuePaise"
    );

    addToGroup(registrationMap, id, registration);
  }

  // 2. Validate and index payments
  for (const payment of payments) {
    const id = requireId(
      payment.registrationId,
      "payment.registrationId"
    );

    const transactionId = requireId(
      payment.transactionId,
      "transactionId"
    );

    requireAmount(
      payment.amountPaise,
      "amountPaise"
    );

    if (!["SUCCESS", "FAILED", "PENDING"].includes(payment.status)) {
      throw new Error(`Invalid payment status: ${payment.status}`);
    }

    addToGroup(paymentMap, id, payment);

    transactionCounts.set(
      transactionId,
      (transactionCounts.get(transactionId) || 0) + 1
    );
  }

  const results = [];

  // 3. Reconcile registrations against payments
  for (const [id, records] of registrationMap) {
    const registration = records[0];
    const linkedPayments = paymentMap.get(id) || [];

    const successfulPayments = linkedPayments.filter(
      (payment) => payment.status === "SUCCESS"
    );

    let status = "MATCHED";
    let reason = "One successful payment matches the amount due.";
    let differencePaise = null;

    if (records.length > 1) {
      status = "DUPLICATE_REGISTRATION";
      reason = "Multiple registration rows share this ID.";
    } else if (
      successfulPayments.some(
        (payment) =>
          transactionCounts.get(payment.transactionId) > 1
      )
    ) {
      status = "DUPLICATE_TRANSACTION";
      reason = "A successful transaction ID appears more than once.";
    } else if (successfulPayments.length > 1) {
      status = "MULTIPLE_PAYMENTS";
      reason = "Multiple distinct successful payments require review.";
    } else if (successfulPayments.length === 0) {
      if (linkedPayments.some(
        (payment) => payment.status === "PENDING"
      )) {
        status = "PAYMENT_PENDING";
        reason = "A payment is pending; none is confirmed successful.";
      } else {
        status = "NO_CONFIRMED_PAYMENT";
        reason = "No successful payment was found.";
      }
    } else if (
      successfulPayments[0].amountPaise !==
      registration.amountDuePaise
    ) {
      status = "AMOUNT_MISMATCH";
      reason = "Confirmed payment amount differs from the amount due.";

      differencePaise =
        registration.amountDuePaise -
        successfulPayments[0].amountPaise;
    }

    results.push({
      registrationId: id,
      status,
      reason,
      differencePaise,
      amountDuePaise: registration.amountDuePaise,
      successfulPaymentCount: successfulPayments.length,
      transactionIds: linkedPayments.map(
        (payment) => payment.transactionId
      )
    });
  }

  // 4. Detect successful payments without registrations
  for (const [id, linkedPayments] of paymentMap) {
    if (registrationMap.has(id)) {
      continue;
    }

    for (const payment of linkedPayments) {
      if (payment.status !== "SUCCESS") {
        continue;
      }

      results.push({
        registrationId: id,
        status: "UNLINKED_PAYMENT",
        reason: "Successful payment has no matching registration.",
        transactionId: payment.transactionId,
        amountPaise: payment.amountPaise
      });
    }
  }

  return results;
}
