import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

/** 관리자: 대기 중인 배정 요청 취소 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    unwrap(await (await supabaseForRequest()).rpc("admin_cancel_offer", { p_offer: (await params).id }));
    return ok(null);
  } catch (e) { return fail(e); }
}
