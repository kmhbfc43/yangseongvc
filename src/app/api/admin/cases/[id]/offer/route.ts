import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";
import { OfferSchema } from "@/server/schemas";

/** 관리자: 사무소에 배정 요청 (수임 신청한 사무소·운영 사무소면 바로 배정) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { officeId, note } = await body(req, OfferSchema);
    const rows = unwrap(await (await supabaseForRequest()).rpc("admin_offer_case", { p_case: (await params).id, p_office: officeId, p_note: note ?? null })) as { offer_id: string | null; assigned: boolean }[];
    return ok({ offerId: rows[0]?.offer_id ?? null, assigned: !!rows[0]?.assigned });
  } catch (e) { return fail(e); }
}
