import { supabaseForRequest } from "@/lib/supabase/server";
import { submitCase, listMyCases } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { SubmitCaseSchema } from "@/server/schemas";

/** GET: cases visible to me (citizen: mine · architect: my office's · admin: all) */
export async function GET() {
  try { return ok(await listMyCases(await supabaseForRequest())); } catch (e) { return fail(e); }
}

/** POST: 민원인 상담 접수 */
export async function POST(req: Request) {
  try {
    const id = await submitCase(await supabaseForRequest(), await body(req, SubmitCaseSchema));
    return ok({ id }, 201);
  } catch (e) { return fail(e); }
}
