import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({ officeId: z.string().uuid().nullable() });

/** 관리자: 운영 사무소 지정 (한 곳) */
export async function POST(req: Request) {
  try {
    const { officeId } = await body(req, Schema);
    unwrap(await (await supabaseForRequest()).rpc("admin_set_operator", { p_office: officeId }));
    return ok(null);
  } catch (e) { return fail(e); }
}
