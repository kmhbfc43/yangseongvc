import { supabaseForRequest } from "@/lib/supabase/server";
import { saveSurvey } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { SurveySchema } from "@/server/schemas";

/** 건축사 현장조사 저장 → 서버에서 적용대상 판정·부담금 재계산 후 스냅샷 저장 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return ok(await saveSurvey(await supabaseForRequest(), (await params).id, await body(req, SurveySchema)));
  } catch (e) { return fail(e); }
}
