
import test from "node:test";
import assert from "node:assert/strict";

import {
  findMissingQrAllocations
} from "../src/qrAllocation.js";

test("detects registration without QR allocation", () => {
  const registrations = [
    { registration_id: "REG-101" },
    { registration_id: "REG-102" },
    { registration_id: "REG-103" }
  ];

  const tickets = [
    { registration_id: "REG-101", qr_code: "QR-001" },
    { registration_id: "REG-103", qr_code: "QR-003" }
  ];

  const results = findMissingQrAllocations(
    registrations,
    tickets
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].registrationId, "REG-102");
  assert.equal(
    results[0].status,
    "QR_ALLOCATION_MISSING"
  );
});

test("detects ticket record with empty QR code", () => {
  const registrations = [
    { registration_id: "REG-104" }
  ];

  const tickets = [
    { registration_id: "REG-104", qr_code: "" }
  ];

  const results = findMissingQrAllocations(
    registrations,
    tickets
  );

  assert.equal(results.length, 1);
  assert.equal(
    results[0].evidence.tickets.length,
    1
  );
});

test("supports differently named join columns", () => {
  const registrations = [
    { registration_id: "REG-105" }
  ];

  const tickets = [
    { booking_ref: "REG-105", qr_code: "QR-005" }
  ];

  const results = findMissingQrAllocations(
    registrations,
    tickets,
    {
      registrationKey: "registration_id",
      ticketKey: "booking_ref",
      qrKey: "qr_code"
    }
  );

  assert.equal(results.length, 0);
});

test("does not flag registration with allocated QR", () => {
  const registrations = [
    { registration_id: "REG-101" }
  ];

  const tickets = [
    { registration_id: "REG-101", qr_code: "QR-001" }
  ];

  const results = findMissingQrAllocations(
    registrations,
    tickets
  );

  assert.deepEqual(results, []);
});

test("rejects invalid input arrays", () => {
  assert.throws(
    () => findMissingQrAllocations(null, []),
    /must be arrays/
  );
});
