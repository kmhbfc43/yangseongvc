import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { integrationEnv } from "@/server/config";
import { lookupParcel } from "@/server/lookup";
import { body, fail, ok } from "@/server/http";
import { ParcelSchema } from "@/server/schemas";

/** 대장·토지 자동 조회 미리보기 (저장 안 함). Signed-in users only, to protect API quotas. */
export async function POST(req: Request) {
  try {
    const sb = await supabaseForRequest();
    const { data } = await sb.auth.getUser();
    if (!data.user) throw new Error("auth_required");
    const { parcel } = await body(req, z.object({ parcel: ParcelSchema }));
    const { prefill, profile } = await lookupParcel(parcel, integrationEnv());
    return ok({ prefill, sources: profile.sources });
  } catch (e) { return fail(e); }
}
