import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";
import { enforce } from "@/server/rateLimit";

const Schema = z.object({ code: z.string().trim().min(6).max(20) });

/** 초대 코드로 사무소 합류. 코드 무차별 대입 방지를 위해 IP별 시도 횟수 제한 */
export async function POST(req: Request) {
  try {
    enforce(req, "join", 10);
    const { code } = await body(req, Schema);
    const officeId = unwrap(await (await supabaseForRequest()).rpc("join_office", { p_code: code })) as string;
    return ok({ officeId });
  } catch (e) { return fail(e); }
}
