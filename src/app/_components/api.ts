/** fetch wrapper for our /api routes: returns `data` or throws with the Korean message from the server */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  if (!json.ok) {
    const err = new Error(json.message ?? json.error ?? "요청 실패") as Error & { code?: string };
    err.code = json.error;
    throw err;
  }
  return json.data as T;
}

export const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
export const fmtDateTime = (s: string) =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(s));
