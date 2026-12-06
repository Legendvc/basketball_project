export const WEB_REQUEST_HEADER = { "X-Training-Web": "1" };

export async function getCurrentUser(signal) {
  const response = await fetch("/v2/auth/me", { signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("无法检查登录状态，请重试。");
  return response.json();
}

async function submitAccount(path, credentials) {
  const response = await fetch(path, {
    method: "POST",
    headers: { ...WEB_REQUEST_HEADER, "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    throw new Error(typeof detail === "string" ? detail : "请检查用户名和密码后重试。");
  }
}

export function registerAccount(credentials) {
  return submitAccount("/v2/auth/register", credentials);
}

export async function loginAccount(credentials) {
  await submitAccount("/v2/auth/browser-login", credentials);
  const user = await getCurrentUser();
  if (!user) throw new Error("无法建立登录会话，请确认浏览器允许本站 Cookie。");
  return user;
}

export async function logoutAccount() {
  const response = await fetch("/v2/auth/logout", { method: "POST", headers: WEB_REQUEST_HEADER });
  if (!response.ok && response.status !== 401) {
    throw new Error("无法退出登录，请重试。");
  }
}

export class SessionExpiredError extends Error {
  constructor() {
    super("登录已失效，请重新登录。");
  }
}

export function requireSession(response) {
  if (response.status === 401) throw new SessionExpiredError();
}
