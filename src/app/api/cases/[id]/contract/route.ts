import { supabaseForRequest } from "@/lib/supabase/server";
import { proposeContract } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { ContractSchema } from "@/server/schemas";

/** 건축사: 용역계약 제안(건축사 서명 포함). 조건 변경 시 민원인 서명은 초기화됨 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await proposeContract(await supabaseForRequest(), (await params).id, await body(req, ContractSchema));
    return ok(null);
  } catch (e) { return fail(e); }
}
