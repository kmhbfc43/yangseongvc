import { supabaseForRequest } from "@/lib/supabase/server";
import { listCitizenCases } from "@/server/cases";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";

/** 민원인: 이 브라우저(쿠키)로 접수한 사건 + 로그인 계정의 사건 */
export async function GET() {
  try { return ok(await listCitizenCases(await supabaseForRequest())); } catch (e) { return fail(e); }
}
