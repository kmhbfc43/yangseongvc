import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";

/** 사무소에서 나가기 (본인) */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    unwrap(await (await supabaseForRequest()).rpc("leave_office", { p_office: (await params).id }));
    return ok(null);
  } catch (e) { return fail(e); }
}
