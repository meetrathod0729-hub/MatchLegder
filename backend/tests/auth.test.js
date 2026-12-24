import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

process.env.CSV_MAX_ROWS = "10";
process.env.DATABASE_URL = "postgres://localhost/test";
process.env.SUPABASE_URL = "https://example.invalid";
process.env.SUPABASE_PUBLISHABLE_KEY = "test";
const { default: app } = await import("../src/app.js");
const { default: prisma } = await import("../src/config/prisma.js");

test("private routes use the verified account", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = globalThis.fetch;
  const api = "http://127.0.0.1:" + server.address().port + "/api";
  const ownerId = "201714da-e032-463a-bb4d-e583b53b0971";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, "https://example.invalid/auth/v1/user");
    return options.headers.Authorization === "Bearer valid"
      ? Response.json({ id: ownerId, email: "test@example.com" })
      : new Response(null, { status: 401 });
  });
  const original = prisma.reconciliationRun.findMany;
  t.after(() => { prisma.reconciliationRun.findMany = original; });
  prisma.reconciliationRun.findMany = async ({ where }) => {
    assert.deepEqual(where, { ownerId });
    return [];
  };
  assert.equal((await request(api + "/health")).status, 200);
  assert.equal((await request(api + "/reconcile/preview", { method: "POST" })).status, 401);
  assert.equal((await request(api + "/runs")).status, 401);
  assert.equal((await request(api + "/runs", { headers: { Authorization: "Bearer invalid" } })).status, 401);
  assert.equal((await request(api + "/runs?ownerId=other", { headers: { Authorization: "Bearer valid" } })).status, 200);

  let saves = 0;
  let stored;
  const transaction = prisma.$transaction;
  t.after(() => { prisma.$transaction = transaction; });
  prisma.$transaction = callback => callback({
    reconciliationRun: { async create({ data }) {
      assert.equal(data.ownerId, ownerId);
      return { id: "saved" };
    } },
    async $executeRaw(sql, runId, payload) {
      const data = JSON.parse(payload);
      stored = data;
      assert.equal(runId, "saved");
      assert.equal(data[0].evidence.related.length, 3);
      saves++;
      return data.length;
    }
  });
  const headers = { Authorization: "Bearer valid" };
  const limits = await request(api + "/reconcile/limits", { headers });
  assert.equal((await limits.json()).maxRows, 10);
  const oversized = new FormData();
  oversized.append("files", new Blob(["id\n" + "1\n".repeat(11)]), "rows.csv");
  const rejected = await request(api + "/reconcile/datasets/preview", {
    method: "POST", headers, body: oversized, signal: AbortSignal.timeout(3000)
  });
  assert.equal(rejected.status, 413);
  assert.match((await rejected.json()).message, /10 rows/);
  const body = new FormData();
  const plan = [];
  function add(role, csv, mapping) {
    body.append("files", new Blob([csv]), role + ".csv");
    plan.push({ role, mapping, join: role === "registrations" ? null :
      { parent: "registrations", source: "Ref", target: "Reg No" } });
  }
  add("registrations", "Reg No,Due,Email\nR1,10,a@example.com",
    { registration_id: "Reg No", amount_due: "Due", email: "Email" });
  add("payments", [
    "Ref,Tx,Paid,State,Email",
    "R1,TX1,10,SUCCESS,a@example.com",
    "WRONG,TX2,10,SUCCESS,A@example.com",
    "OTHER,TX3,10,SUCCESS,a@example.com",
    "UNKNOWN,TX3,10,SUCCESS,"
  ].join("\n"), { transaction_id: "Tx", amount: "Paid", status: "State", email: "Email" });
  add("attendees", "Ref,Person\nR1,A", { attendee_id: "Person" });
  add("tickets", "Ref,Ticket,QR\nR1,B,QR1", { ticket_id: "Ticket", qr_code: "QR" });
  add("reference", "Ref,Code\nR1,C", { reference_id: "Code" });
  body.append("plan", JSON.stringify(plan));
  async function post(path) {
    const response = await request(api + "/reconcile/datasets" + path, {
      method: "POST", headers: { Authorization: "Bearer valid" }, body
    });
    const result = await response.json();
    assert.ok(response.ok, result.message);
    return result.data;
  }
  assert.equal((await post("/preview")).length, 5);
  assert.equal((await post("/review")).payments, 1);
  assert.equal(saves, 0);
  const run = await post("");
  assert.equal(run.summary.MATCHED, 1);
  assert.equal(run.summary.UNLINKED_PAYMENT, 3);
  const exception = run.results.find(row => row.transactionId === "TX2");
  assert.equal(exception.status, "UNLINKED_PAYMENT");
  assert.equal(exception.registrationId, "WRONG");
  assert.equal(exception.evidence.suggestedMatch.suggestedRegistrationId, "R1");
  assert.equal(exception.evidence.suggestedMatch.requiresReview, true);
  for (const row of run.results.filter(row => row.id !== exception.id)) {
    assert.equal(row.evidence.suggestedMatch, null);
  }
  const saved = stored.find(row => row.id === exception.id);
  assert.equal(saved.classification, "UNLINKED_PAYMENT");
  assert.deepEqual(saved.evidence, exception.evidence);
  assert.equal(saves, 1);
});
