import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({ code: z.string().trim().min(6).max(20) });

/** 초대 코드로 사무소 합류 */
export async function POST(req: Request) {
  try {
    const { code } = await body(req, Schema);
    const officeId = unwrap(await (await supabaseForRequest()).rpc("join_office", { p_code: code })) as string;
    return ok({ officeId });
  } catch (e) { return fail(e); }
}
