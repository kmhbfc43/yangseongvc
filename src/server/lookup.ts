/**
 * Address → public registry data → prefilled eligibility check.
 *
 *   1. juso:      address text → candidates → Parcel (codes + PNU)
 *   2. stage A (parallel, each independent):
 *        건축HUB 표제부 · 총괄표제부 · 층별개요 · 지역지구구역
 *        VWorld 토지이용계획 · 개별공시지가 · 토지특성
 *   3. stage B (only for 집합건축물 / 다세대): 건축HUB 전유공용면적 (paged)
 *   4. prefillFromRegistry(): normalized profile → eligibility inputs + hints
 *
 * A failing source never fails the lookup: its status is recorded and the
 * architect fills those fields by hand.
 */
import { fetchHub, type HubOperation } from "@/integrations/buildingHub";
import { SourceError, type HttpOptions } from "@/integrations/http";
import { searchAddress, toParcel, type Parcel } from "@/integrations/juso";
import { fetchLandCharacteristics, fetchLandPrice, fetchLandUse } from "@/integrations/vworld";
import { prefillFromRegistry, type RegistryProfile, type SourceKey, type SourceStatus } from "@/domain/registry";
import type { IntegrationEnv } from "./config";

export interface LookupOptions extends HttpOptions {
  /** clock injection for tests */
  now?: () => Date;
}

export async function findAddress(keyword: string, env: IntegrationEnv, opts: LookupOptions = {}) {
  // 검색은 사람이 기다리므로 짧게: 5초, 재시도 1번
  const list = await searchAddress(keyword, env.JUSO_API_KEY, { timeoutMs: 5000, retries: 1, ...opts });
  return list.map((c) => ({ candidate: c, parcel: toParcel(c) }));
}

async function settle<T>(key: SourceKey, sources: RegistryProfile["sources"], at: string, fn: () => Promise<T[]>): Promise<T[]> {
  try {
    const rows = await fn();
    sources[key] = { status: rows.length ? "ok" : "empty", count: rows.length, fetchedAt: at };
    return rows;
  } catch (e) {
    const err = e instanceof SourceError ? e : new SourceError("network", key, (e as Error).message);
    const s: SourceStatus = {
      status: err.kind === "not_configured" ? "skipped" : err.kind === "no_data" ? "empty" : "error",
      error: err.kind === "no_data" ? undefined : `${err.kind}: ${err.message}`,
      count: 0,
      fetchedAt: at,
    };
    sources[key] = s;
    return [];
  }
}

/** Seoul-time calendar year (공시지가·토지특성 기준연도) */
function kstYear(d: Date) {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric" }).format(d));
}

export async function lookupParcel(parcel: Parcel, env: IntegrationEnv, opts: LookupOptions = {}) {
  const now = opts.now?.() ?? new Date();
  const at = now.toISOString();
  const year = kstYear(now);
  const sources: RegistryProfile["sources"] = {};
  const hub = <K extends HubOperation>(op: K) => () => fetchHub(op, parcel, env.DATA_GO_KR_KEY, opts);
  const vk = env.VWORLD_API_KEY, vd = env.VWORLD_DOMAIN;

  // 공시지가·토지특성 are published mid-year: fall back to last year when this year is empty
  const withFallback = <T>(f: (y: number) => Promise<T[]>) => async () => {
    const cur = await f(year);
    return cur.length ? cur : f(year - 1);
  };

  const [titles, recap, floors, hubZones, landUse, landPrices, landChar] = await Promise.all([
    settle("hub.title", sources, at, hub("title")),
    settle("hub.recap", sources, at, hub("recap")),
    settle("hub.floors", sources, at, hub("floors")),
    settle("hub.zones", sources, at, hub("zones")),
    settle("vworld.landUse", sources, at, () => fetchLandUse(parcel.pnu, vk, vd, opts)),
    settle("vworld.landPrice", sources, at, withFallback((y) => fetchLandPrice(parcel.pnu, y, vk, vd, opts))),
    settle("vworld.landChar", sources, at, withFallback((y) => fetchLandCharacteristics(parcel.pnu, y, vk, vd, opts))),
  ]);

  // stage B: unit-level areas only where units exist
  const needUnits = titles.some((t) => t.registerKind === "collective" || /다세대|공동주택/.test(`${t.mainPurpose} ${t.etcPurpose}`));
  const exposAreas = needUnits
    ? await settle("hub.exposArea", sources, at, hub("exposArea"))
    : ((sources["hub.exposArea"] = { status: "skipped", fetchedAt: at }), [] as RegistryProfile["exposAreas"]);

  const profile: RegistryProfile = {
    parcel,
    fetchedAt: at,
    sources,
    titles,
    recap,
    floors,
    exposAreas,
    hubZones,
    landUse,
    landPrices,
    landChar,
  };
  return { profile, prefill: prefillFromRegistry(profile) };
}
