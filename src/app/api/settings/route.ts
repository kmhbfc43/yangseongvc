import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

export const dynamic = "force-dynamic";

/** 화면이 알아야 하는 공개 설정 (계정 연결 허용 여부, 사무소 자동 승인 여부) */
export async function GET() {
  try { return ok(unwrap(await (await supabaseForRequest()).rpc("public_settings"))); } catch (e) { return fail(e); }
}
