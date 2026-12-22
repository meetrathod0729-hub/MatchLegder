import { authHeaders } from "./client.js";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export async function getUploadLimits() {
  const response = await fetch(API_URL + "/api/reconcile/limits", { headers: await authHeaders() });
  if (!response.ok) throw Error("Could not load upload limits");
  return response.json();
}

export async function requestDatasets(files, action = "") {
  const body = new FormData();
  for (const { file } of files) body.append("files", file);
  if (action !== "/preview") {
    body.append("plan", JSON.stringify(files.map(({ role, mapping, join }) => ({ role, mapping, join }))));
  }
  const response = await fetch(API_URL + "/api/reconcile/datasets" + action, {
    method: "POST",
    headers: await authHeaders(),
    body
  });
  if (response.status === 413 && !response.headers.get("content-type")?.includes("json")) {
    throw Error("Upload exceeds the hosting provider's request limit.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Request failed");
  return result.data;
}
