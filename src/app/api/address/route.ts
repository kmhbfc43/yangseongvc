import { integrationEnv } from "@/server/config";
import { findAddress } from "@/server/lookup";
import { fail, ok } from "@/server/http";

/**
 * 주소 검색 (도로명주소 API). Open to visitors so the 1-minute intake works before sign-in.
 * The key stays on the server. TODO before launch: per-IP rate limit (e.g. Vercel WAF rule).
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    if (q.trim().length < 2 || q.length > 100) return ok([]);
    return ok(await findAddress(q, integrationEnv()));
  } catch (e) { return fail(e); }
}
