import { supabaseForRequest } from "@/lib/supabase/server";
import { releaseCase } from "@/server/cases";
import { fail, ok } from "@/server/http";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await releaseCase(await supabaseForRequest(), (await params).id); return ok(null); } catch (e) { return fail(e); }
}
