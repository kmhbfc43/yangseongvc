import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

/** 수임 신청 취소 (배정 전) */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    unwrap(await (await supabaseForRequest()).rpc("withdraw_application", { p_application: (await params).id }));
    return ok(null);
  } catch (e) { return fail(e); }
}
