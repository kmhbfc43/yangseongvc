import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";
import { OfferResponseSchema } from "@/server/schemas";

/** 사무소: 관리자 배정 요청 수락 또는 거절 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { accept, reason } = await body(req, OfferResponseSchema);
    unwrap(await (await supabaseForRequest()).rpc("respond_to_offer", { p_offer: (await params).id, p_accept: accept, p_reason: reason ?? null }));
    return ok(null);
  } catch (e) { return fail(e); }
}
