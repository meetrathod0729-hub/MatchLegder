
import test from "node:test";
import assert from "node:assert/strict";

import {
  validatePlan
} from "../src/datasets.js";

test("valid registration and ticket joins are accepted", () => {
  const files = [
    {
      role: "registrations",
      headers: ["registration_id", "amount_due"],
      mapping: {
        registration_id: "registration_id",
        amount_due: "amount_due"
      }
    },
    {
      role: "payments",
      headers: [
        "transaction_id",
        "amount",
        "status",
        "registration_id"
      ],
      mapping: {
        transaction_id: "transaction_id",
        amount: "amount",
        status: "status",
        registration_id: "registration_id"
      },
      join: {
        source: "registration_id",
        parent: "registrations",
        target: "registration_id"
      }
    },
    {
      role: "tickets",
      headers: ["ticket_id", "booking_ref", "qr_code"],
      mapping: {
        ticket_id: "ticket_id",
        registration_id: "booking_ref",
        qr_code: "qr_code"
      },
      join: {
        source: "booking_ref",
        parent: "registrations",
        target: "registration_id"
      }
    }
  ];

  assert.doesNotThrow(() => validatePlan(files));
});
