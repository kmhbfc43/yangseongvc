import { supabaseForRequest } from "@/lib/supabase/server";
import { claimCase } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { ClaimSchema } from "@/server/schemas";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { officeId } = await body(req, ClaimSchema);
    return ok(await claimCase(await supabaseForRequest(), (await params).id, officeId));
  } catch (e) { return fail(e); }
}
