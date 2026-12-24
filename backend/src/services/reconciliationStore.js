
import prisma from "../config/prisma.js";

const timeout = Number(process.env.RECONCILIATION_TIMEOUT_MS ?? 1800000);
if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2147483647) {
  throw Error("Invalid RECONCILIATION_TIMEOUT_MS");
}
const batchSize = 10000;

export async function saveRun(ownerId, data) {
  const { registrationCount, paymentCount, summary, results } = data;
  // Keep every batch in the same transaction so partial runs never become visible.
  return prisma.$transaction(async tx => {
    const run = await tx.reconciliationRun.create({
      data: { ownerId, registrationCount, paymentCount, summary },
      select: { id: true }
    });
    const started = Date.now();
    for (let i = 0; i < results.length; i += batchSize) {
      const batch = results.slice(i, i + batchSize).map(item => ({
        id: item.id,
        registration: item.registrationId,
        classification: item.status,
        reason: item.reason,
        evidence: item.evidence
      }));
      // Bind one JSON payload instead of thousands of individual SQL parameters.
      const inserted = await tx.$executeRaw`
        INSERT INTO "ReconciliationResult"
          ("id", "runId", "registrationId", "classification", "reason", "evidence", "updatedAt")
        SELECT id, ${run.id}::uuid, registration, classification, reason, evidence, CURRENT_TIMESTAMP
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS rows(id uuid, registration text, classification text, reason text, evidence jsonb)
      `;
      if (inserted !== batch.length) throw Error("Incomplete reconciliation batch");
      if (results.length > batchSize) {
        console.info("Reconciliation pending commit: %d/%d rows (%d ms)", i + inserted, results.length, Date.now() - started);
      }
    }
    return run;
  }, { timeout });
}

export function listRuns(ownerId) {
  return prisma.reconciliationRun.findMany({
    where: { ownerId },
    select: {
      id: true,
      registrationCount: true,
      paymentCount: true,
      summary: true,
      createdAt: true,
      _count: {
        select: { results: true }
      }
    },
    orderBy: { createdAt: "desc" },
    take: 30
  });
}


export function getRun(ownerId, id) {
  return prisma.reconciliationRun.findFirst({
    where: {
      id,
      ownerId
    },
    select: {
      id: true,
      registrationCount: true,
      paymentCount: true,
      summary: true,
      createdAt: true,
      _count: {
        select: { results: true }
      }
    }
  });
}

export async function updateReview(
  ownerId,
  id,
  expectedVersion,
  reviewStatus,
  note
) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.reconciliationResult.findUnique({
      where: { id, run: { ownerId } }
    });

    if (!current) {
      return { error: "NOT_FOUND" };
    }

    if (current.classification === "MATCHED") {
      return { error: "NOT_REVIEWABLE" };
    }

    if (current.version !== expectedVersion) {
      return { error: "CONFLICT" };
    }

    const updated = await tx.reconciliationResult.updateMany({
      where: {
        id,
        run: { ownerId },
        version: expectedVersion
      },
      data: {
        reviewStatus,
        reviewNote: note,
        version: { increment: 1 }
      }
    });

    if (updated.count !== 1) {
      return { error: "CONFLICT" };
    }

    await tx.reviewEvent.create({
      data: {
        resultId: id,
        fromStatus: current.reviewStatus,
        toStatus: reviewStatus,
        note,
        actor: ownerId
      }
    });

    const result = await tx.reconciliationResult.findUnique({
      where: { id, run: { ownerId } },
      include: {
        events: { orderBy: { createdAt: "asc" } }
      }
    });

    return { result };
  });
}


export async function listRunResults(
  ownerId,
  runId,
  page = 1,
  pageSize = 100
) {
  const run = await prisma.reconciliationRun.findFirst({
    where: {
      id: runId,
      ownerId
    },
    select: { id: true }
  });

  if (!run) {
    return null;
  }

  const where = {
    runId,
    run: { ownerId }
  };

  const [total, results] = await Promise.all([
    prisma.reconciliationResult.count({ where }),

    prisma.reconciliationResult.findMany({
      where,
      orderBy: [
        { createdAt: "asc" },
        { id: "asc" }
      ],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        registrationId: true,
        classification: true,
        reason: true,
        evidence: true,
        reviewStatus: true,
        reviewNote: true,
        version: true,
        createdAt: true
      }
    })
  ]);

  return {
    results,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  };
}
