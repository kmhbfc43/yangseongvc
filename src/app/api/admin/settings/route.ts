import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

export const dynamic = "force-dynamic";

/** 관리자: 전체 설정 (RLS로 관리자만 행이 보임) */
export async function GET() {
  try {
    const sb = await supabaseForRequest();
    return ok(unwrap(await sb.from("app_settings").select("key, value, description, updated_at").order("key")));
  } catch (e) { return fail(e); }
}

const Schema = z.union([
  z.object({
    key: z.enum(["office_auto_approve", "office_auto_dispatch", "link_anonymous_cases_on_login", "case_auto_assign"]),
    value: z.boolean(),
  }),
  // 배정 요청 수락 기한(시간), 보수 조정 요청 횟수(0 = 제한 없음)
  z.object({ key: z.literal("offer_response_hours"), value: z.number().int().min(1).max(720) }),
  z.object({ key: z.literal("fee_change_max_requests"), value: z.number().int().min(0).max(20) }),
]);

/** 관리자: 설정 변경 (예: 사무소 자동 승인 켜기/끄기) */
export async function POST(req: Request) {
  try {
    const { key, value } = await body(req, Schema);
    unwrap(await (await supabaseForRequest()).rpc("admin_set_setting", { p_key: key, p_value: value }));
    return ok({ key, value });
  } catch (e) { return fail(e); }
}
