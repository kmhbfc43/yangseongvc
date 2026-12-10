import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { integrationEnv } from "@/server/config";
import { refreshCaseRegistry } from "@/server/registry";
import { body, fail, ok } from "@/server/http";
import { ParcelSchema } from "@/server/schemas";

/**
 * 사건의 대장·토지 정보 조회 후 스냅샷 저장.
 * body.parcel (optional): the architect corrects the lot before pulling.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { parcel } = await body(req, z.object({ parcel: ParcelSchema.optional() }));
    return ok(await refreshCaseRegistry(await supabaseForRequest(), (await params).id, integrationEnv(), parcel));
  } catch (e) { return fail(e); }
}
