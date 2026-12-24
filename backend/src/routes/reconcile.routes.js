import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { prepareDatasets } from "../services/datasets.js";
import { suggestPaymentMatches } from "../../../packages/reconciliation-engine/src/suggestions.js";
import { reconcile } from "../../../packages/reconciliation-engine/src/match.js";
import {
  csvStorage, fileBytes, limit, uploadLimits, registrationRows, paymentRows
} from "../services/parseCsv.js";

import { saveRun } from "../services/reconciliationStore.js";

const router = Router();

router.get("/limits", (req, res) => res.json(uploadLimits));

const maxImports = limit("CSV_MAX_CONCURRENT", 1);
let activeImports = 0;
router.use((req, res, next) => {
  if (req.method !== "POST") return next();
  if (activeImports >= maxImports) {
    res.set("Retry-After", "10");
    return res.status(429).json({ success: false, message: "Another import is running. Retry shortly." });
  }
  activeImports++;
  res.once("close", () => { activeImports--; });
  next();
});

// File upload configuration
const upload = multer({
  storage: csvStorage,
  limits: {
    fileSize: fileBytes + 1,
    fields: 1,
    fieldSize: 65536,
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

    const registrationPreview = files.registrations.csv;

    const paymentPreview = files.payments.csv;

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
    res.json({ success: true, data: req.files.map(file => file.csv) });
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
    registrations: registrationRows(files.registrations.csv, mapping.registrations),
    payments: paymentRows(files.payments.csv, mapping.payments),
    related: new Map()
  };
}

router.post("/", uploadFiles, run);
router.post("/datasets", datasets, run);



async function run(req, res) {
  let reconciliationData;

  // Stage 1: Validate and reconcile uploaded data
  try {
    const {
      registrations,
      payments,
      related,
      qrExceptions = []
    } = Array.isArray(req.files)
      ? prepare(req)
      : legacyData(req);

    // Step A: Run the existing payment reconciliation.
    const paymentResults = reconcile(registrations, payments);
    const suggestions = suggestPaymentMatches(registrations, payments);
    const suggestionsByTransaction = new Map();
    for (const suggestion of suggestions) {
      suggestionsByTransaction.set(suggestion.transactionId, suggestion);
    }

    // A repeated transaction ID cannot identify a single payment reliably.
    const seen = new Set();
    for (const { transactionId } of payments) {
      if (!suggestionsByTransaction.has(transactionId)) continue;
      if (seen.has(transactionId)) suggestionsByTransaction.delete(transactionId);
      else seen.add(transactionId);
    }

    const registrationsById =
      groupByRegistrationId(registrations);

    const paymentsById =
      groupByRegistrationId(payments);

    // Step B: Prepare payment results for storage.
    const detailedPaymentResults = paymentResults.map(item => {
      const suggestion = item.status === "UNLINKED_PAYMENT"
        ? suggestionsByTransaction.get(item.transactionId)
        : undefined;

      return {
        ...item,
        id: randomUUID(),

        evidence: {
          related: related.get(item.registrationId) || [],
          registrations:
            registrationsById.get(item.registrationId) || [],
          payments:
            paymentsById.get(item.registrationId) || [],
          suggestedMatch: suggestion ?? null
        },

        reviewStatus: "OPEN",
        reviewNote: null,
        version: 0
      };
    });

    // Step C: Convert QR exceptions into results
    // that our existing database can store.
    const detailedQrResults = qrExceptions.map(
      (issue) => ({
        id: randomUUID(),
        registrationId: issue.registrationId,
        status: issue.status,
        reason: issue.reason,

        evidence: {
          related: related.get(issue.registrationId) || [],
          registrations:
            registrationsById.get(issue.registrationId) || [],
          payments:
            paymentsById.get(issue.registrationId) || [],
          tickets: issue.evidence?.tickets || []
        },

        reviewStatus: "OPEN",
        reviewNote: null,
        version: 0
      })
    );

    // Step D: Combine both result types.
    // Payment classifications remain unchanged.
    const detailedResults = [
      ...detailedPaymentResults,
      ...detailedQrResults
    ];

    const summary = createSummary(detailedResults);

    reconciliationData = {
      registrationCount: registrations.length,
      paymentCount: payments.length,

      summary,
      results: detailedResults,

      qrExceptions,
      qrSummary: {
        missingAllocations: detailedQrResults.length
      }
    };

  } catch (error) {
    console.error(
      "Reconciliation validation failed:",
      error.message
    );

    return res.status(400).json({
      success: false,
      message: error.message
    });
  }

  // Stage 2: Persist all results in PostgreSQL.
  try {
    const savedRun = await saveRun(
      req.userId,
      reconciliationData
    );

    return res.status(201).json({
      success: true,
      message: "Reconciliation completed and saved",
      data: {
        runId: savedRun.id,
        ...reconciliationData
      }
    });

  } catch (error) {
    console.error(
      "Failed to save reconciliation:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Reconciliation completed, but results could not be saved. Please try again."
    });
  }
}

export default router;
