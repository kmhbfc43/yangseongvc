import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({
  caseId: z.string().uuid(),
  officeId: z.string().uuid(),
  note: z.string().trim().max(1000).optional(),
  estFeeKrw: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  earliestVisit: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

/** 수임 신청 (자동 배정 설정이면 바로 배정) */
export async function POST(req: Request) {
  try {
    const i = await body(req, Schema);
    const rows = unwrap(await (await supabaseForRequest()).rpc("apply_for_case", {
      p_case: i.caseId, p_office: i.officeId, p_note: i.note ?? null,
      p_est_fee: i.estFeeKrw ?? null, p_earliest_visit: i.earliestVisit ?? null,
    })) as { application_id: string; assigned: boolean }[];
    return ok(rows[0] ?? null, 201);
  } catch (e) { return fail(e); }
}
