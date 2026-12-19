import { createHash, timingSafeEqual as tse } from "node:crypto";
import { integrationEnv } from "@/server/config";
import { findAddress, lookupParcel } from "@/server/lookup";
import { ok } from "@/server/http";
import { registryBundle } from "@/domain";
import type { Parcel } from "@/integrations/juso";

/** 길이가 달라도 시간이 같도록 해시를 먼저 비교 (타이밍 공격 방지) */
function timingSafeEqual(a: string, b: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return tse(h(a), h(b));
}

export const dynamic = "force-dynamic";

/** Fixed sample parcel (마포구 연남로5길 24) used only to check that each source answers. */
const SAMPLE: Parcel = {
  sigunguCd: "11440", bjdongCd: "12400", platGbCd: "0", bun: "0504", ji: "0042",
  pnu: "1144012400105040042",
  jibunAddr: "서울특별시 마포구 연남동 504-42", roadAddr: "서울특별시 마포구 연남로5길 24",
  sidoName: "서울특별시", sigunguName: "마포구", bdMgtSn: "1144012400105040042016359",
};

/**
 * GET /api/health            → which keys are set (booleans only) and the serving region
 * GET /api/health?deep=1     → also calls every source once (일괄 불러오기 포함); requires HEALTH_TOKEN
 *                    &bundle=1 → plus the sample parcel's 다섯 묶음 (public data only), to check field mapping
 *                              (header x-health-token, or &token= for tools that can't send headers)
 */
export async function GET(req: Request) {
  const env = integrationEnv();
  const configured = {
    supabase: !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    dataGoKr: !!env.DATA_GO_KR_KEY,
    juso: !!env.JUSO_API_KEY,
    vworld: !!env.VWORLD_API_KEY,
    vworldDomain: env.VWORLD_DOMAIN || null,
  };
  const base = { region: process.env.VERCEL_REGION ?? "local", configured };

  const params = new URL(req.url).searchParams;
  const deep = params.get("deep") === "1";
  const token = process.env.HEALTH_TOKEN;
  if (!deep) return ok(base);
  const given = req.headers.get("x-health-token") ?? params.get("token");
  if (!token || !given || !timingSafeEqual(given, token)) return ok({ ...base, deep: "token_required" });

  let juso: string;
  try { juso = (await findAddress("연남로5길 24", env)).length ? "ok" : "empty"; }
  catch (e) { juso = `error: ${(e as Error).message}`; }
  const { profile, prefill } = await lookupParcel(SAMPLE, env, { extended: true });
  return ok({ ...base, sources: { juso, ...profile.sources }, ...(params.get("bundle") === "1" ? { bundle: registryBundle(profile, prefill) } : {}) });
}
