/**
 * Small HTTP helper for Korean public-data APIs.
 * - timeout per call, two retries with backoff on network/5xx/timeouts
 * - classifies failures so the pipeline can return partial results
 * - fetch is injectable so tests run on recorded fixtures (no network)
 */
export type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export type SourceErrorKind =
  | "not_configured" // API key missing in env
  | "timeout"
  | "network"
  | "http" // non-2xx
  | "auth" // key invalid / not approved
  | "quota" // daily limit exceeded
  | "bad_request"
  | "no_data" // valid call, nothing found
  | "parse" // unexpected response shape
  | "maintenance"; // provider shows a planned-outage page instead of data

export class SourceError extends Error {
  constructor(
    public kind: SourceErrorKind,
    public source: string,
    message: string,
    /** maintenance: when the provider says service returns, as written on its notice (e.g. "12월 19일(토) 06:00") */
    public until?: string,
  ) {
    super(`[${source}] ${kind}: ${message}`);
  }
}

export interface HttpOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  retries?: number;
}

const defaultFetch: FetchLike = (url, init) => fetch(url, init as RequestInit);

export async function getText(source: string, url: string, opts: HttpOptions = {}): Promise<string> {
  const f = opts.fetch ?? defaultFetch;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const retries = opts.retries ?? 2;
  let last: SourceError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    // public gateways drop connections intermittently: back off 0.5s, 1.5s before retrying
    if (attempt > 0) await new Promise((r) => setTimeout(r, attempt === 1 ? 500 : 1500));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await f(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      const body = await res.text();
      if (res.ok) return body;
      last = new SourceError(res.status >= 500 ? "http" : res.status === 401 || res.status === 403 ? "auth" : "http", source, `HTTP ${res.status}`);
      if (res.status < 500) break; // don't retry 4xx
    } catch (e) {
      last = new SourceError((e as Error).name === "AbortError" ? "timeout" : "network", source, (e as Error).message);
    } finally {
      clearTimeout(timer);
    }
  }
  throw last!;
}

export function parseJson(source: string, text: string): unknown {
  const t = text.trim();
  // data.go.kr gateway sometimes answers errors in XML even when JSON was requested
  if (t.startsWith("<")) {
    const code = /<returnReasonCode>(\d+)<\/returnReasonCode>|<resultCode>(\d+)<\/resultCode>/.exec(t);
    const msg = /<returnAuthMsg>([^<]+)<\/returnAuthMsg>|<resultMsg>([^<]+)<\/resultMsg>/.exec(t);
    // 데이터 대신 웹 페이지(점검 안내·차단 화면 등)가 온 경우: 제목과 본문 앞부분을 남겨 원인을 알 수 있게
    if (!code && /<html|<!doctype/i.test(t)) {
      const title = /<title[^>]*>([^<]*)<\/title>/i.exec(t)?.[1]?.trim() ?? "";
      const text = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      if (/서비스\s*(중단|중지)|점검/.test(text)) throw new SourceError("maintenance", source, `${title} ${text.slice(0, 300)}`, maintenanceUntil(text));
      throw new SourceError("http", source, `HTML page instead of data: [${title}] ${text.slice(0, 300)}`);
    }
    throw gatewayError(source, code?.[1] ?? code?.[2] ?? "", msg?.[1] ?? msg?.[2] ?? t.slice(0, 120));
  }
  try {
    return JSON.parse(t);
  } catch {
    throw new SourceError("parse", source, `not JSON: ${t.slice(0, 120)}`);
  }
}

/** 점검 안내문의 "일 시 2026년 12월 18일(금) 18:00 ~ 12월 19일(토) 06:00"에서 끝나는 때 */
export function maintenanceUntil(text: string): string | undefined {
  const m = /~\s*((?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일\s*(?:\([^)]*\))?\s*\d{1,2}:\d{2})/.exec(text);
  return m?.[1]?.replace(/^\d{4}년\s*/, "").replace(/\s+/g, " ").trim();
}

/** data.go.kr gateway codes → error kinds */
export function gatewayError(source: string, code: string, msg: string): SourceError {
  const c = String(code).padStart(2, "0");
  if (["20", "30", "31", "32", "33"].includes(c) || /SERVICE_KEY|ACCESS_DENIED|PERMISSION/.test(msg))
    return new SourceError("auth", source, `${c} ${msg}`);
  if (c === "22" || c === "23" || /LIMITED_NUMBER/.test(msg)) return new SourceError("quota", source, `${c} ${msg}`);
  if (c === "10" || c === "11") return new SourceError("bad_request", source, `${c} ${msg}`);
  if (c === "03") return new SourceError("no_data", source, `${c} ${msg}`);
  return new SourceError("http", source, `${c} ${msg}`);
}

/** Public APIs return one item as an object and many as an array; nothing as "" or missing. */
export function asArray<T = Record<string, unknown>>(v: unknown): T[] {
  if (v == null || v === "") return [];
  return (Array.isArray(v) ? v : [v]) as T[];
}

/** "1,234.5" | " 12 " | 12 | "" → number | null */
export function num(v: unknown): number | null {
  if (v == null) return null;
  const s = String(v).replace(/,/g, "").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** "20151120" → "2015-11-20" */
export function ymd(v: unknown): string | null {
  const s = str(v);
  if (!s || !/^\d{8}$/.test(s)) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

export function qs(params: Record<string, string | number | null | undefined>): string {
  return Object.entries(params)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
}
