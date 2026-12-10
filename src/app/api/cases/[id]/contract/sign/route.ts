import { supabaseForRequest } from "@/lib/supabase/server";
import { signContract } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { SignSchema } from "@/server/schemas";

/** 민원인: 화면에 표시된 금액(feeSeen)과 DB 금액이 같을 때만 서명 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { feeSeen } = await body(req, SignSchema);
    await signContract(await supabaseForRequest(), (await params).id, feeSeen);
    return ok(null);
  } catch (e) { return fail(e); }
}
