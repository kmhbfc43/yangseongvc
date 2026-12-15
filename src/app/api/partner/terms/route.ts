import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({ officeId: z.string().uuid(), version: z.string().min(1).max(50) });

/** 참여 사무소 이용약관 동의 (본 버전이 현재 버전과 같아야 함) */
export async function POST(req: Request) {
  try {
    const i = await body(req, Schema);
    unwrap(await (await supabaseForRequest()).rpc("accept_partner_terms", { p_office: i.officeId, p_version: i.version }));
    return ok(null);
  } catch (e) { return fail(e); }
}
