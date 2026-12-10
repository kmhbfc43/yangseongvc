/**
 * Small fixed-window limiter per client IP, kept in instance memory.
 * Good enough for the preview: Fluid Compute reuses instances, so most bursts hit the same counter.
 * Before launch, add a Vercel WAF rate-limit rule as the real guard.
 */
const buckets = new Map<string, { start: number; count: number }>();

export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/** true = allowed. Throws "rate_limited" otherwise when used via enforce(). */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || now - b.start >= windowMs) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
    return true;
  }
  b.count += 1;
  return b.count <= max;
}

export function enforce(req: Request, scope: string, max: number, windowMs = 10 * 60_000) {
  if (!allow(`${scope}:${clientIp(req)}`, max, windowMs)) throw new Error("rate_limited");
}
