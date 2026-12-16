import { integrationEnv } from "@/server/config";
import { findAddress } from "@/server/lookup";
import { fail, ok } from "@/server/http";
import { enforce } from "@/server/rateLimit";

/**
 * 주소 검색 (도로명주소 API). Open to visitors so the 1-minute intake works before sign-in.
 * The key stays on the server. Per-IP limit here; add a Vercel WAF rule before launch.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    if (q.trim().length < 2 || q.length > 100) return ok([]);
    enforce(req, "address", 60);
    const res = ok(await findAddress(q, integrationEnv()));
    // 같은 검색어는 하루 동안 CDN에서 바로 응답
    res.headers.set("Cache-Control", "public, max-age=300, s-maxage=86400");
    return res;
  } catch (e) { return fail(e); }
}
