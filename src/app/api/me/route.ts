import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok } from "@/server/http";
import { getMe } from "@/server/me";

export const dynamic = "force-dynamic";

export async function GET() {
  try { return ok(await getMe(await supabaseForRequest())); } catch (e) { return fail(e); }
}
