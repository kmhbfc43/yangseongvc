import { supabaseForRequest } from "@/lib/supabase/server";
import { answerFeeRequest } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { FeeAnswerSchema } from "@/server/schemas";

/** 건축사: 보수 조정 요청에 답 (금액을 주면 다시 제안, 비우면 현재 금액 유지) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await answerFeeRequest(await supabaseForRequest(), (await params).id, await body(req, FeeAnswerSchema));
    return ok(null);
  } catch (e) { return fail(e); }
}
