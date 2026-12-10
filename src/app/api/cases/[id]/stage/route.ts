import { supabaseForRequest } from "@/lib/supabase/server";
import { transition } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { StageSchema } from "@/server/schemas";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return ok(await transition(await supabaseForRequest(), (await params).id, await body(req, StageSchema)));
  } catch (e) { return fail(e); }
}
