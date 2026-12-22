import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepareDatasets } from "../src/services/datasets.js";
import { suggest } from "../../packages/reconciliation-engine/src/datasets.js";
import { reconcile } from "../../packages/reconciliation-engine/src/match.js";

function file(role, csv, source, parent = "registrations", target = "Reg No") {
  const mapping = suggest(role, csv.split(/\r?\n/)[0].split(","));
  return { buffer: Buffer.from(csv), role, mapping, join: { source, parent, target } };
}

function run(...files) {
  return prepareDatasets(files, files);
}

const root = file("registrations", "Reg No,amount_due\nR1,10\nR2,20");
const direct = file("payments", "booking_ref,transaction_id,amount,status\nR1,T1,10,SUCCESS\nunknown,T2,14,SUCCESS\nother,T3,14,PENDING", "booking_ref");
const people = file("attendees", "attendee_id,registration_id,name\nA1,R1,Sam", "registration_id");

test("two files preserve unmatched payments and accommodate aliases", () => {
  const { registrations, payments, counts } = run(root, direct);
  assert.equal(counts.payments, 1);
  assert.equal(payments.length, 3);
  assert.deepEqual(reconcile(registrations, payments).map(r => r.status),
    ["MATCHED", "NO_CONFIRMED_PAYMENT", "UNLINKED_PAYMENT"]);
});

test("existing CSV fixtures still work", () => {
  const fixture = name => readFileSync(new URL("../../tests/fixtures/" + name + ".csv", import.meta.url), "utf8");
  const { registrations, payments } = run(
    file("registrations", fixture("registrations-custom")),
    file("payments", fixture("payments"), "registration_id", "registrations", "Registration Number")
  );
  assert.equal(reconcile(registrations, payments)[0].status, "MATCHED");
});

test("five files resolve multi-hop joins independently of upload order", () => {
  const via = file("payments", "participant_id,txn_id,amount,status\nA1,T1,10,SUCCESS", "participant_id", "attendees", "attendee_id");
  const tickets = file("tickets", "ticket_id,attendee_id,qr_code\nQ1,A1,QR1", "attendee_id", "attendees", "attendee_id");
  const reference = file("reference", "reference_id,booking_ref,label\nK1,R1,Group", "booking_ref");
  const data = run(via, tickets, reference, root, people);
  assert.equal(data.payments[0].registrationId, "R1");
  assert.equal(data.related.get("R1").length, 3);
  assert.equal(data.related.get("R1")[2].name, "Sam");
  assert.equal(reconcile(data.registrations, data.payments)[0].status, "MATCHED");
});

test("rejects unsupported counts, duplicate sources, missing and incompatible fields", () => {
  assert.throws(() => run(root), /two to five/);
  assert.throws(() => run(...Array.from({length: 6}, (_, i) => file("payments", "x\n" + i))), /two to five/);
  assert.throws(() => run(root, direct, direct), /same CSV/);
  assert.throws(() => run(root, direct, { ...people, role: "payments" }), /once/);
  assert.throws(() => run(root, { ...direct, mapping: { ...direct.mapping, amount: "status" } }), /twice/);
  assert.throws(() => run(root, { ...direct, mapping: {} }), /transaction_id/);
  for (const source of ["amount", "status", "transaction_id", "missing"]) {
    assert.throws(() => run(root, { ...direct, join: { ...direct.join, source } }), /join/);
  }
});

test("rejects cycles, blank, disjoint and ambiguous keys", () => {
  assert.throws(() => run(root, direct, { ...people, join: { parent: "attendees", source: "name", target: "name" } }), /Circular/);
  for (const [id, message] of [["", /blank/], ["R9", /no matching/]]) {
    assert.throws(() => run(root, direct, file("attendees", "attendee_id,registration_id\nA1," + id, "registration_id")), message);
  }
  const dup = file("registrations", "Reg No,amount_due,key\nR1,10,X\nR2,20,X");
  assert.throws(() => run(dup, { ...direct, join: { ...direct.join, target: "key" } }), /multiple registrations/);
});
