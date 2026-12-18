import test from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../src/match.js";

const registration = (id, amount = 50000) => ({
  registrationId: id,
  amountDuePaise: amount
});

const payment = (
  id,
  transactionId,
  amount = 50000,
  status = "SUCCESS"
) => ({
  registrationId: id,
  transactionId,
  amountPaise: amount,
  status
});

test("correct payment is matched", () => {
  const result = reconcile(
    [registration("REG-1")],
    [payment("REG-1", "TXN-1")]
  );

  assert.equal(result[0].status, "MATCHED");
});

test("missing payment is detected", () => {
  const result = reconcile([registration("REG-2")], []);

  assert.equal(result[0].status, "NO_CONFIRMED_PAYMENT");
});

test("pending payment is not confirmed", () => {
  const result = reconcile(
    [registration("REG-3")],
    [payment("REG-3", "TXN-3", 50000, "PENDING")]
  );

  assert.equal(result[0].status, "PAYMENT_PENDING");
});

test("amount mismatch is detected", () => {
  const result = reconcile(
    [registration("REG-4")],
    [payment("REG-4", "TXN-4", 30000)]
  );
  assert.equal(result[0].status, "AMOUNT_MISMATCH");
  assert.equal(result[0].differencePaise, 20000);
});

test("multiple successful payments require review", () => {
  const result = reconcile(
    [registration("REG-5")],
    [
      payment("REG-5", "TXN-5A"),
      payment("REG-5", "TXN-5B")
    ]
  );

  assert.equal(result[0].status, "MULTIPLE_PAYMENTS");
});

test("duplicate transaction ID is detected", () => {
  const result = reconcile(
    [registration("REG-6")],
    [
      payment("REG-6", "TXN-6"),
      payment("REG-6", "TXN-6")
    ]
  );

  assert.equal(result[0].status, "DUPLICATE_TRANSACTION");
});

test("duplicate registration ID is detected", () => {
  const result = reconcile(
    [registration("REG-7"), registration("REG-7")],
    [payment("REG-7", "TXN-7")]
  );

  assert.equal(result[0].status, "DUPLICATE_REGISTRATION");
});

test("unlinked successful payment is detected", () => {
  const result = reconcile(
    [],
    [payment("UNKNOWN", "TXN-8")]
  );

  assert.equal(result[0].status, "UNLINKED_PAYMENT");
});

test("invalid monetary values are rejected", () => {
  assert.throws(
    () => reconcile([registration("REG-9", 500.75)], []),
    /integer paise/
  );
});
