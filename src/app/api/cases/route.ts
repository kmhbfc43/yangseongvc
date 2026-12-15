import { supabaseForRequest } from "@/lib/supabase/server";
import { submitCase, listMyCases } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { enforce } from "@/server/rateLimit";
import { SubmitCaseSchema } from "@/server/schemas";

/** GET: cases visible to me (citizen: mine · architect: my office's · admin: all) */
export async function GET() {
  try { return ok(await listMyCases(await supabaseForRequest())); } catch (e) { return fail(e); }
}

/**
 * POST: 민원인 상담 접수. 로그인 없이도 가능 — 사건 조회 토큰은 httpOnly 쿠키(yc_cases)에 저장.
 * 카카오 등으로 로그인한 경우 계정에 연결해 접수.
 */
export async function POST(req: Request) {
  try {
    enforce(req, "submit", 10);
    const r = await submitCase(await supabaseForRequest(), await body(req, SubmitCaseSchema));
    return ok(r, 201);
  } catch (e) { return fail(e); }
}
