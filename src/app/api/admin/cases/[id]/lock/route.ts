import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { locked } = await body(req, z.object({ locked: z.boolean() }));
    const sb = await supabaseForRequest();
    unwrap(await sb.rpc("admin_set_lock", { p_case: (await params).id, p_locked: locked }));
    return ok(null);
  } catch (e) { return fail(e); }
}
