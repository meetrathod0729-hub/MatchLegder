
import prisma from "../config/prisma.js";

export async function saveRun(ownerId, data) {
  return prisma.reconciliationRun.create({
    data: {
      ownerId,
      registrationCount: data.registrationCount,
      paymentCount: data.paymentCount,
      summary: data.summary,
      
results: {
  create: data.results.map((item) => ({
    id: item.id,
    registrationId: item.registrationId,
    classification: item.status,
    reason: item.reason,
    evidence: item.evidence
  }))
}

    },
    include: {
      results: {
        orderBy: { createdAt: "asc" }
      }
    }
  });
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
  return prisma.reconciliationRun.findUnique({
    where: { id, ownerId },
    include: {
      results: {
        orderBy: { createdAt: "asc" },
        include: {
          events: {
            orderBy: { createdAt: "asc" }
          }
        }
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
