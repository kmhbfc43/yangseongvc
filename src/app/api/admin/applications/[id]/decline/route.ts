import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

/** 관리자: 수임 신청 거절 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    unwrap(await (await supabaseForRequest()).rpc("admin_decline_application", { p_application: (await params).id }));
    return ok(null);
  } catch (e) { return fail(e); }
}
