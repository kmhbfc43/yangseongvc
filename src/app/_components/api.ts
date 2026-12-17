import { isDemoClient } from "@/demo/flag";

/** fetch wrapper for our /api routes: returns `data` or throws with the Korean message from the server */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  // 데모 모드: 공공데이터 조회 말고는 이 브라우저의 예시 데이터로 처리 (실제 DB에 닿지 않음)
  if (isDemoClient()) {
    const { demoApi, passThrough } = await import("@/demo/router");
    if (!passThrough(url)) return (await demoApi(url, init?.method ?? (init?.body !== undefined ? "POST" : "GET"), init?.body)) as T;
  }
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
