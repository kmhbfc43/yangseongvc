import { supabaseForRequest } from "@/lib/supabase/server";
import { linkCookieCases } from "@/server/cases";
import { fail, ok } from "@/server/http";

/** 로그인한 민원인: 이 브라우저로 접수한 사건을 계정에 연결 (설정 link_anonymous_cases_on_login이 켜져 있을 때만) */
export async function POST() {
  try { return ok({ linked: await linkCookieCases(await supabaseForRequest()) }); } catch (e) { return fail(e); }
}
