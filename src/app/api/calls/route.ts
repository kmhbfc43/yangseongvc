import { supabaseForRequest } from "@/lib/supabase/server";
import { listOpenCalls } from "@/server/cases";
import { fail, ok } from "@/server/http";

/** 배차 대기열 (승인된 사무소 소속 건축사만, 개인정보 제외) */
export async function GET() {
  try { return ok(await listOpenCalls(await supabaseForRequest())); } catch (e) { return fail(e); }
}
