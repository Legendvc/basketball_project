async function getJson(path, query, signal) {
  const params = new URLSearchParams(query);
  const response = await fetch(`${path}?${params}`, { signal });

  if (!response.ok) {
    throw new Error(`请求失败（HTTP ${response.status}）。`);
  }

  return response.json();
}

export function getTrainingSummary({ userId, limit, signal }) {
  return getJson("/v2/training-summary", { user_id: userId, limit }, signal);
}

export async function getTrainingByDate({ userId, date, signal }) {
  const { records } = await getJson(
    "/v2/training-by-date",
    { user_id: userId, training_date: date },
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(training),
    });
  } catch {
    throw new Error(uncertain);
  }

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

export function updateTraining({ userId, trainingId, fields }) {
  const params = new URLSearchParams({ user_id: userId });
  return writeTraining(`/v2/training/${trainingId}?${params}`, "PUT", fields);
}

export async function deleteTraining({ userId, trainingId }) {
  const params = new URLSearchParams({ user_id: userId });
  const uncertain = "无法确认是否已删除。请先查询当天的训练记录，再决定是否重试。";
  let response;
  try {
    response = await fetch(`/v2/training/${trainingId}?${params}`, { method: "DELETE" });
  } catch {
    throw new Error(uncertain);
  }

  if (response.status === 204) return true;
  if (response.status === 404) return false;
  if (response.status >= 500) throw new Error(uncertain);
  throw new Error(`删除失败（HTTP ${response.status}）。`);
}
