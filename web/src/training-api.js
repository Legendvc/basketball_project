import { requireSession, WEB_REQUEST_HEADER } from "./account-api.js";

async function getJson(path, query, signal) {
  const params = new URLSearchParams(query);
  const response = await fetch(`${path}?${params}`, { signal });

  requireSession(response);
  if (!response.ok) {
    throw new Error(`请求失败（HTTP ${response.status}）。`);
  }

  return response.json();
}

export function getTrainingSummary({ limit, signal }) {
  return getJson("/v2/training-summary", { limit }, signal);
}

export async function getTrainingByDate({ date, signal }) {
  const { records } = await getJson(
    "/v2/training-by-date",
    { training_date: date },
    signal,
  );
  return records;
}

async function writeTraining(path, method, training) {
  const uncertain = "无法确认是否已保存。请先查询当天的训练记录，再决定是否重试。";
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...WEB_REQUEST_HEADER, "Content-Type": "application/json" },
      body: JSON.stringify(training),
    });
  } catch {
    throw new Error(uncertain);
  }

  requireSession(response);
  if (response.status >= 500) throw new Error(uncertain);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const reason = typeof detail === "string" ? detail : detail?.[0]?.msg;
    throw new Error(reason?.replace(/^Value error, /, "") || `保存失败（HTTP ${response.status}）。`);
  }
  if (!body?.date) throw new Error(uncertain);

  return body;
}

export function createTraining(training) {
  return writeTraining("/v2/training", "POST", training);
}

export function updateTraining({ trainingId, fields }) {
  return writeTraining(`/v2/training/${trainingId}`, "PUT", fields);
}

export async function deleteTraining({ trainingId }) {
  const uncertain = "无法确认是否已删除。请先查询当天的训练记录，再决定是否重试。";
  let response;
  try {
    response = await fetch(`/v2/training/${trainingId}`, { method: "DELETE", headers: WEB_REQUEST_HEADER });
  } catch {
    throw new Error(uncertain);
  }

  requireSession(response);
  if (response.status === 204) return true;
  if (response.status === 404) return false;
  if (response.status >= 500) throw new Error(uncertain);
  throw new Error(`删除失败（HTTP ${response.status}）。`);
}
