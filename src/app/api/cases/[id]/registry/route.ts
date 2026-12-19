import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { integrationEnv } from "@/server/config";
import { latestCaseRegistry, refreshCaseRegistry } from "@/server/registry";
import { body, fail, ok } from "@/server/http";
import { enforce } from "@/server/rateLimit";
import { ParcelSchema } from "@/server/schemas";

/**
 * 공공자료 일괄 불러오기: 건축물·토지·토지이용규제·공간정보·과세 조회 후 스냅샷 저장.
 * body.parcel (optional): the architect corrects the lot before pulling.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    enforce(req, "registry", 60); // 한 번에 공공 API 6~8회 호출 — IP별 횟수 제한
    const { parcel } = await body(req, z.object({ parcel: ParcelSchema.optional() }));
    return ok(await refreshCaseRegistry(await supabaseForRequest(), (await params).id, integrationEnv(), parcel));
  } catch (e) { return fail(e); }
}

/** 지난번 일괄 불러오기 결과 (조회는 다시 하지 않음). 없으면 null. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return ok(await latestCaseRegistry(await supabaseForRequest(), (await params).id));
  } catch (e) { return fail(e); }
}
