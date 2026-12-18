BEGIN;
ALTER TABLE "ReconciliationRun" ADD COLUMN "ownerId" UUID;
CREATE INDEX "ReconciliationRun_ownerId_createdAt_idx" ON "ReconciliationRun" ("ownerId", "createdAt");
-- Only the trusted Prisma connection should access these tables.
ALTER TABLE "ReconciliationRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReconciliationResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReviewEvent" ENABLE ROW LEVEL SECURITY;
COMMIT;
