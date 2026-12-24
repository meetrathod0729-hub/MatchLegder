import { Router } from "express";
import { z } from "zod";
import {
  listRuns,
  getRun,
  updateReview,
  listRunResults
} from "../services/reconciliationStore.js";

const router = Router();

const reviewSchema = z.object({
  reviewStatus: z.enum([
    "OPEN",
    "INVESTIGATING",
    "RESOLVED"
  ]),
  note: z.string().trim().min(3).max(2000),
  version: z.number().int().nonnegative()
}).strict();

router.get("/", async (req, res) => {
  try {
    const runs = await listRuns(req.userId);
    res.json({ success: true, data: runs });
  } catch (error) {
    console.error("List runs failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load runs"
    });
  }
});

router.get("/:id", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      message: "Invalid run ID"
    });
  }

  try {
    const run = await getRun(req.userId, req.params.id);

    if (!run) {
      return res.status(404).json({
        success: false,
        message: "Run not found"
      });
    }

    res.json({ success: true, data: run });
  } catch (error) {
    console.error("Get run failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load run"
    });
  }
});

router.patch("/results/:id/review", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      message: "Invalid result ID"
    });
  }

  const parsed = reviewSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid review decision"
    });
  }

  try {
    const outcome = await updateReview(
      req.userId,
      req.params.id,
      parsed.data.version,
      parsed.data.reviewStatus,
      parsed.data.note
    );

    if (outcome.error === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Result not found"
      });
    }

    if (outcome.error === "NOT_REVIEWABLE") {
      return res.status(409).json({
        success: false,
        message: "Matched results do not require exception review"
      });
    }

    if (outcome.error === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "Review has changed. Reload before saving."
      });
    }

    res.json({ success: true, data: outcome.result });
  } catch (error) {
    console.error("Save review failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to save review"
    });
  }
});


router.get("/:id/results", async (req, res) => {
  const { id } = req.params;

  if (!z.uuid().safeParse(id).success) {
    return res.status(400).json({
      success: false,
      message: "Invalid run ID"
    });
  }

  const querySchema = z.object({
    page: z.coerce.number().int().min(1).max(100000),
    pageSize: z.coerce.number().int().min(1).max(100)
  });

  const parsed = querySchema.safeParse({
    page: req.query.page ?? 1,
    pageSize: req.query.pageSize ?? 100
  });

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid pagination parameters"
    });
  }

  try {
    const data = await listRunResults(
      req.userId,
      id,
      parsed.data.page,
      parsed.data.pageSize
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Run not found"
      });
    }

    return res.json({
      success: true,
      data
    });
  } catch (error) {
    console.error("Load run results failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load run results"
    });
  }
});


export default router;
