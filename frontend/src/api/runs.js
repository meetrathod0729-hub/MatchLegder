
import { authHeaders } from "./client.js";

// Use the same backend URL convention as reconcile.js.
// Adjust VITE_API_URL if your project uses another env name.
const API_BASE =
  import.meta.env.VITE_API_URL ||
  "http://localhost:8000";

async function getData(path) {
  const headers = await authHeaders();

  const response = await fetch(
    `${API_BASE.replace(/\/$/, "")}/api${path}`,
    { headers }
  );

  const body = await response.json();

  if (!response.ok || !body.success) {
    throw new Error(
      body.message || "Unable to load saved data"
    );
  }

  return body.data;
}

export function fetchRuns() {
  return getData("/runs");
}

export function fetchRunResults(runId, page = 1) {
  return getData(
    `/runs/${encodeURIComponent(runId)}/results?page=${page}&pageSize=100`
  );
}
