import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok } from "@/server/http";
import { partnerOverview } from "@/server/partner";

export const dynamic = "force-dynamic";

/** 참여 사무소 화면: 내 사무소, 열린 요청(가린 정보), 내 신청, 배정된 사건 */
export async function GET() {
  try { return ok(await partnerOverview(await supabaseForRequest())); } catch (e) { return fail(e); }
}
