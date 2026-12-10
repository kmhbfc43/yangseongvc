import { supabaseForRequest } from "@/lib/supabase/server";
import { getCase } from "@/server/cases";
import { fail, ok } from "@/server/http";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return ok(await getCase(await supabaseForRequest(), (await params).id)); } catch (e) { return fail(e); }
}
