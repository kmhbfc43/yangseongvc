import { supabaseForRequest } from "@/lib/supabase/server";
import { savePlan } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { PlanSchema } from "@/server/schemas";

/** 변경 후 양성화 내역 저장 (현장조사 전 예비 입력, 금액 계산 없음) */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return ok(await savePlan(await supabaseForRequest(), (await params).id, await body(req, PlanSchema)));
  } catch (e) { return fail(e); }
}
