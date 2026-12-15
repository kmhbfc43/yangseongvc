import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({ officeId: z.string().uuid() });

/** 관리자: 사건 배정·재배정 (민원인 계약 서명 전까지) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { officeId } = await body(req, Schema);
    unwrap(await (await supabaseForRequest()).rpc("admin_assign_case", { p_case: (await params).id, p_office: officeId }));
    return ok(null);
  } catch (e) { return fail(e); }
}
