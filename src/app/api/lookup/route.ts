import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { integrationEnv } from "@/server/config";
import { lookupParcel } from "@/server/lookup";
import { registryBundle } from "@/domain";
import { body, fail, ok } from "@/server/http";
import { enforce } from "@/server/rateLimit";
import { ParcelSchema } from "@/server/schemas";

/**
 * 대장·토지 자동 조회 미리보기 (저장 안 함).
 * Open to visitors for the self-check (each lookup is 6–8 public-API calls), so visitors get a
 * tighter per-IP limit than signed-in users.
 */
export async function POST(req: Request) {
  try {
    let signedIn = false;
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      const sb = await supabaseForRequest();
      signedIn = !!(await sb.auth.getUser()).data.user;
    }
    enforce(req, signedIn ? "lookup-user" : "lookup", signedIn ? 100 : 15);
    const { parcel } = await body(req, z.object({ parcel: ParcelSchema }));
    const { prefill, profile } = await lookupParcel(parcel, integrationEnv());
    return ok({ prefill, sources: profile.sources, bundle: registryBundle(profile, prefill) });
  } catch (e) { return fail(e); }
}
