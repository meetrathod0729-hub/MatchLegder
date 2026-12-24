import test from "node:test";
import assert from "node:assert/strict";
import {suggestPaymentMatches} from "../src/suggestions.js";

test("suggests a match using email and amount", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@gmail.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "WRONG-101",
      transactionId: "TXN-101",
      email: "RAHUL@gmail.com ",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  const suggestions = suggestPaymentMatches(
    registrations,
    payments
  );

  assert.equal(suggestions.length, 1);
  assert.equal(
    suggestions[0].suggestedRegistrationId,
    "REG-101"
  );
  assert.equal(suggestions[0].requiresReview, true);
});

test("does not suggest a mismatched amount", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@gmail.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "WRONG-101",
      transactionId: "TXN-101",
      email: "rahul@gmail.com",
      amountPaise: 30000,
      status: "SUCCESS"
    }
  ];

  assert.equal(
    suggestPaymentMatches(registrations, payments).length,
    0
  );
});

test("does not suggest an ambiguous registration", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "family@gmail.com",
      amountDuePaise: 50000
    },
    {
      registrationId: "REG-102",
      email: "family@gmail.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "UNKNOWN",
      transactionId: "TXN-101",
      email: "family@gmail.com",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});

test("does not suggest already linked payments", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@gmail.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "REG-101",
      transactionId: "TXN-101",
      email: "rahul@gmail.com",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});

test("ignores pending payments", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@gmail.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "UNKNOWN",
      transactionId: "TXN-101",
      email: "rahul@gmail.com",
      amountPaise: 50000,
      status: "PENDING"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});

test("rejects duplicate transaction suggestions", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@example.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "WRONG-101",
      transactionId: "TXN-DUP",
      email: "rahul@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    },
    {
      registrationId: "WRONG-102",
      transactionId: "TXN-DUP",
      email: "other@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});

test("rejects competing payments for one registration", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@example.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "WRONG-101",
      transactionId: "TXN-101",
      email: "rahul@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    },
    {
      registrationId: "WRONG-102",
      transactionId: "TXN-102",
      email: "rahul@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});

test("rejects suggestions for already-paid registrations", () => {
  const registrations = [
    {
      registrationId: "REG-101",
      email: "rahul@example.com",
      amountDuePaise: 50000
    }
  ];

  const payments = [
    {
      registrationId: "REG-101",
      transactionId: "TXN-PAID",
      email: "rahul@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    },
    {
      registrationId: "WRONG-101",
      transactionId: "TXN-OTHER",
      email: "rahul@example.com",
      amountPaise: 50000,
      status: "SUCCESS"
    }
  ];

  assert.deepEqual(
    suggestPaymentMatches(registrations, payments),
    []
  );
});
