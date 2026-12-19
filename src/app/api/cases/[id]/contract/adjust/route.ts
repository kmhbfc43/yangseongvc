import { supabaseForRequest } from "@/lib/supabase/server";
import { requestFeeChange } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { FeeRequestSchema } from "@/server/schemas";

/** 소유자: 계약 전 보수 조정 요청 (희망 금액·사유) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requestFeeChange(await supabaseForRequest(), (await params).id, await body(req, FeeRequestSchema));
    return ok(null);
  } catch (e) { return fail(e); }
}
