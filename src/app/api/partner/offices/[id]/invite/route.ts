import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

/** 동료 초대 코드 (7일, 1회용). 원문은 이 응답에서만 보이고 DB에는 해시만 저장 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const code = unwrap(await (await supabaseForRequest()).rpc("create_office_invite", { p_office: (await params).id })) as string;
    return ok({ code });
  } catch (e) { return fail(e); }
}
