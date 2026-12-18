
import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { prepareDatasets } from "../services/datasets.js";

import { reconcile } from "../../../packages/reconciliation-engine/src/match.js";

import {
  previewCsv,
  parseRegistrations,
  parsePayments
} from "../services/parseCsv.js";

import { saveRun } from "../services/reconciliationStore.js";

const router = Router();

// File upload configuration
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 5
  },
  fileFilter(req, file, callback) {
    if (!file.originalname.toLowerCase().endsWith(".csv")) {
      return callback(new Error("Only CSV files are supported"));
    }

    callback(null, true);
  }
});

const uploadFiles = upload.fields([
  { name: "registrations", maxCount: 1 },
  { name: "payments", maxCount: 1 }
]);

// Extract both uploaded files
function getFiles(req) {
  const registrations = req.files?.registrations?.[0];
  const payments = req.files?.payments?.[0];

  if (!registrations || !payments) {
    throw new Error("Upload both registration and payment CSV files");
  }

  return { registrations, payments };
}

// Parse column mapping submitted from frontend
function parseMapping(rawMapping) {
  if (!rawMapping) {
    return {};
  }

  let mapping;

  try {
    mapping = JSON.parse(rawMapping);
  } catch {
    throw new Error("Invalid mapping JSON");
  }

  if (
    !mapping ||
    typeof mapping !== "object" ||
    Array.isArray(mapping)
  ) {
    throw new Error("Invalid column mapping");
  }

  return mapping;
}

// Group source records by registration ID
function groupByRegistrationId(records) {
  const grouped = new Map();

  for (const record of records) {
    const id = record.registrationId;

    if (!grouped.has(id)) {
      grouped.set(id, []);
    }

    grouped.get(id).push(record);
  }

  return grouped;
}

// Count reconciliation classifications
function createSummary(results) {
  const summary = {};

  for (const item of results) {
    summary[item.status] = (summary[item.status] || 0) + 1;
  }

  return summary;
}

// POST /api/reconcile/preview
// Preview uploaded files before reconciliation
router.post("/preview", uploadFiles, (req, res) => {
  try {
    const files = getFiles(req);

    const registrationPreview = previewCsv(
      files.registrations.buffer
    );

    const paymentPreview = previewCsv(
      files.payments.buffer
    );

    return res.status(200).json({
      success: true,
      data: {
        registrations: registrationPreview,
        payments: paymentPreview
      }
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

const datasets = upload.array("files", 5);
router.post("/datasets/preview", datasets, (req, res) => {
  try {
    if (!req.files?.length) throw Error("Select a CSV file.");
    res.json({ success: true, data: req.files.map(file => previewCsv(file.buffer)) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

function prepare(req) {
  return prepareDatasets(req.files || [], JSON.parse(req.body.plan || "null"));
}

router.post("/datasets/review", datasets, (req, res) => {
  try {
    res.json({ success: true, data: prepare(req).counts });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

function legacyData(req) {
  const files = getFiles(req);
  const mapping = parseMapping(req.body.mapping);
  return {
    registrations: parseRegistrations(files.registrations.buffer, mapping.registrations),
    payments: parsePayments(files.payments.buffer, mapping.payments),
    related: new Map()
  };
}

router.post("/", uploadFiles, run);
router.post("/datasets", datasets, run);

async function run(req, res) {
  let reconciliationData;

  // Stage 1: Validate and reconcile uploaded data
  try {
    const { registrations, payments, related } =
      Array.isArray(req.files) ? prepare(req) : legacyData(req);

    // Execute existing matching engine
    const results = reconcile(registrations, payments);

    // Index normalized records for evidence lookup
    const registrationsById =
      groupByRegistrationId(registrations);

    const paymentsById =
      groupByRegistrationId(payments);

    // Attach evidence and stable IDs to every result
    const detailedResults = results.map((item) => ({
      ...item,

      id: randomUUID(),

      evidence: {
        related: related.get(item.registrationId) || [],
        registrations:
          registrationsById.get(item.registrationId) || [],

        payments:
          paymentsById.get(item.registrationId) || []
      },

      reviewStatus: "OPEN",
      reviewNote: null,
      version: 0
    }));

    const summary = createSummary(detailedResults);

    reconciliationData = {
      registrationCount: registrations.length,
      paymentCount: payments.length,
      summary,
      results: detailedResults
    };
  } catch (error) {
    console.error("Reconciliation validation failed:", error.message);

    return res.status(400).json({
      success: false,
      message: error.message
    });
  }

  // Stage 2: Persist the completed reconciliation
  try {
    const savedRun = await saveRun(req.userId, reconciliationData);

    return res.status(201).json({
      success: true,
      message: "Reconciliation completed and saved",
      data: {
        runId: savedRun.id,
        ...reconciliationData
      }
    });
  } catch (error) {
    console.error("Failed to save reconciliation:", error);

    return res.status(500).json({
      success: false,
      message:
        "Reconciliation completed, but results could not be saved. Please try again."
    });
  }
}

export default router;
