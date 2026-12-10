import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({ status: z.enum(["pending", "approved", "suspended"]), dispatchEnabled: z.boolean() });

/** 관리자: 사무소 승인/정지, 배차 허용 (권한 검사는 DB 함수에서) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const i = await body(req, Schema);
    const sb = await supabaseForRequest();
    unwrap(await sb.rpc("admin_review_office", { p_office: (await params).id, p_status: i.status, p_dispatch: i.dispatchEnabled }));
    return ok(null);
  } catch (e) { return fail(e); }
}
