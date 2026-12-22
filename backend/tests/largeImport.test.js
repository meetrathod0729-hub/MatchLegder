import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { suggest } from "../../packages/reconciliation-engine/src/datasets.js";

test("250k CSV import with simulated authentication and database", { skip: !process.env.MATCHLEDGER_STRESS_DIR }, async t => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  process.env.SUPABASE_URL = "https://example.invalid";
  process.env.SUPABASE_PUBLISHABLE_KEY = "test";
  const { default: app } = await import("../src/app.js");
  const { default: prisma } = await import("../src/config/prisma.js");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async () => Response.json({ id: crypto.randomUUID(), email: "test@example.com" }));
  let saved = 0;
  prisma.$transaction = fn => fn({
    reconciliationRun: { create: async () => ({ id: crypto.randomUUID() }) },
    async $executeRaw(sql, runId, payload) {
      const data = JSON.parse(payload);
      assert.ok(data.length <= 10000);
      saved += data.length;
      return data.length;
    }
  });
  const body = new FormData();
  const plan = ["registrations", "payments", "tickets"].map(role => {
    const csv = readFileSync(process.env.MATCHLEDGER_STRESS_DIR + "/" + role + ".csv");
    body.append("files", new Blob([csv]), role + ".csv");
    const mapping = suggest(role, csv.subarray(0, csv.indexOf(10)).toString().trim().split(","));
    return { role, mapping, join: role === "registrations" ? null :
      { parent: "registrations", source: "registration_id", target: "registration_id" } };
  });
  body.append("plan", JSON.stringify(plan));
  async function post(path) {
    const response = await request("http://127.0.0.1:" + server.address().port + "/api/reconcile/datasets" + path,
      { method: "POST", headers: { Authorization: "Bearer test" }, body });
    const result = await response.json();
    assert.ok(response.ok, result.message);
    return result.data;
  }
  const previews = await post("/preview");
  assert.deepEqual(previews.map(p => p.totalRows), [250000, 250000, 225000]);
  assert.ok(previews.every(p => p.sampleRows.length === 5));
  const review = await post("/review");
  assert.equal(review.payments, 237500);
  assert.equal(review.tickets, 225000);
  const result = await post("");
  assert.equal(result.registrationCount, 250000);
  assert.equal(result.paymentCount, 250000);
  assert.equal(result.qrSummary.missingAllocations, 50000);
  assert.equal(saved, result.results.length);
  assert.equal(saved, 312500);
  assert.equal(result.summary.MATCHED, 212500);
  assert.equal(result.summary.UNLINKED_PAYMENT, 12500);
  console.log("Peak RSS (KiB)", process.resourceUsage().maxRSS);
});
