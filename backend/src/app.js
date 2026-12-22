import { fileBytes } from "./services/parseCsv.js";
import express from "express";
import requireUser from "./middleware/auth.js";
import cors from "cors";
import runsRoutes from "./routes/runs.routes.js";
import reconcileRoutes from "./routes/reconcile.routes.js";

const app = express();

app.disable("x-powered-by");

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173"
}));

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "MatchLedger API running"
  });
});

app.use("/api", requireUser);
app.use("/api/reconcile", reconcileRoutes);
app.use(express.json({ limit: "20kb" }));
app.use("/api/runs", runsRoutes);

app.use((error, req, res, next) => {
  if (error.code === "CSV_LIMIT" || error.code === "LIMIT_FILE_SIZE") {
    const message = error.code === "CSV_LIMIT" ? error.message :
      "Maximum " + fileBytes / 1024 ** 2 + " MiB per CSV.";
    return res.status(413).json({ success: false, message });
  }
  console.error("Upload error:", error.message);

  res.status(400).json({
    success: false,
    message: "Invalid upload or file size exceeded"
  });
});

export default app;
