/**
 * 국가공간정보센터 VWorld 속성 API (api.vworld.kr/ned/data)
 *  - getLandUseAttr        토지이용계획 (용도지역·지구·구역, 포함/저촉/접합)
 *  - getIndvdLandPriceAttr 개별공시지가
 *  - getLandCharacteristics 토지특성 (지목, 면적, 도로접면)
 * Key: VWORLD_API_KEY, issued for a registered domain (VWORLD_DOMAIN).
 * Field names to be confirmed with scripts/probe-apis.ts on first live run.
 */
import { asArray, getText, num, parseJson, qs, SourceError, str, type HttpOptions } from "./http";

const SOURCE = "vworld";
const BASE = "https://api.vworld.kr/ned/data";

type Row = Record<string, unknown>;

export interface LandUseRecord {
  name: string; // 용도지역지구명 e.g. 제2종일반주거지역, 개발제한구역, 소로2류(폭 8M~10M)
  code: string | null;
  /** 포함 / 저촉 / 접합 */
  relation: "included" | "conflicting" | "adjacent" | null;
}

export interface LandPriceRecord {
  year: number | null;
  month: number | null;
  pricePerSqm: number | null; // 개별공시지가 원/㎡
}

export interface LandCharacteristicsRecord {
  landCategory: string | null; // 지목
  area: number | null; // 토지면적
  roadSide: string | null; // 도로접면: 광대로한면, 중로각지, 소로한면, 세로(가), 세로(불), 맹지 …
  useSituation: string | null; // 토지이용상황
  year: number | null;
}

async function call(op: string, container: string[], params: Record<string, string | number | undefined>, key: string | undefined, domain: string | undefined, opts: HttpOptions): Promise<Row[]> {
  if (!key) throw new SourceError("not_configured", SOURCE, "VWORLD_API_KEY missing");
  const url = `${BASE}/${op}?${qs({ key, domain, format: "json", numOfRows: 100, pageNo: 1, ...params })}`;
  const data = parseJson(`${SOURCE}.${op}`, await getText(`${SOURCE}.${op}`, url, opts)) as Record<string, unknown>;
  // response: { <container>: { field: [...], totalCount, resultCode, resultMsg } }  (container names vary by op)
  // known names first, then any top-level object shaped like a result box (VWorld spellings vary by op)
  const looksLikeBox = (v: unknown) => !!v && typeof v === "object" && ("field" in v || "resultCode" in v || "totalCount" in v);
  const names = [...container, ...Object.keys(data).filter((k) => !container.includes(k) && looksLikeBox(data[k]))];
  for (const c of names) {
    const box = data[c] as { field?: unknown; resultCode?: string; resultMsg?: string } | undefined;
    if (!looksLikeBox(box)) continue;
    if (!box) continue;
    if (box.resultCode && !["", "OK", "INFO-000"].includes(box.resultCode)) {
      const kind = /KEY|AUTH|INCORRECT_KEY|UNAVAILABLE_KEY/i.test(`${box.resultCode} ${box.resultMsg}`) ? "auth" : "http";
      throw new SourceError(kind, `${SOURCE}.${op}`, `${box.resultCode} ${box.resultMsg ?? ""}`);
    }
    return asArray<Row>(box.field);
  }
  // explicit error envelope
  const err = (data.response ?? data.error) as { status?: string; error?: { code?: string; text?: string } } | undefined;
  if (err?.error) throw new SourceError(/KEY/i.test(err.error.code ?? "") ? "auth" : "http", `${SOURCE}.${op}`, `${err.error.code} ${err.error.text}`);
  throw new SourceError("parse", `${SOURCE}.${op}`, `no result box; top-level keys: ${Object.keys(data).join(",") || "(none)"}`);
}

const relation = (v: unknown): LandUseRecord["relation"] => {
  const s = str(v) ?? "";
  if (s.includes("포함") || s === "1") return "included";
  if (s.includes("저촉") || s === "2") return "conflicting";
  if (s.includes("접합") || s === "3") return "adjacent";
  return null;
};

export async function fetchLandUse(pnu: string, key?: string, domain?: string, opts: HttpOptions = {}): Promise<LandUseRecord[]> {
  const rows = await call("getLandUseAttr", ["landUses"], { pnu }, key, domain, opts);
  return rows
    .map((r) => ({
      name: str(r.prposAreaDstrcCodeNm) ?? "",
      code: str(r.prposAreaDstrcCode),
      relation: relation(r.cnflcAtNm ?? r.cnflcAt),
    }))
    .filter((r) => r.name !== "");
}

export async function fetchLandPrice(pnu: string, year: number, key?: string, domain?: string, opts: HttpOptions = {}): Promise<LandPriceRecord[]> {
  const rows = await call("getIndvdLandPriceAttr", ["indvdLandPrices"], { pnu, stdrYear: year }, key, domain, opts);
  return rows.map((r) => ({ year: num(r.stdrYear), month: num(r.stdrMt), pricePerSqm: num(r.pblntfPclnd) }));
}

export async function fetchLandCharacteristics(pnu: string, year: number, key?: string, domain?: string, opts: HttpOptions = {}): Promise<LandCharacteristicsRecord[]> {
  // container is spelled "landCharacterstics" in VWorld's own responses; accept both
  const rows = await call("getLandCharacteristics", ["landCharacterstics", "landCharacteristics"], { pnu, stdrYear: year }, key, domain, opts);
  return rows.map((r) => ({
    landCategory: str(r.lndcgrCodeNm),
    area: num(r.lndpclAr),
    roadSide: str(r.roadSideCodeNm),
    useSituation: str(r.ladUseSittnNm),
    year: num(r.stdrYear),
  }));
}

/* ── 연속지적도 필지 경계 (2D 데이터 API, LP_PA_CBND_BUBUN) ─────────────────────── */

export interface ParcelShape {
  /** [lat, lng] 바깥 고리들 (멀티폴리곤이면 여러 개) */
  rings: [number, number][][];
  center: [number, number];
  jibun: string | null;
}

/**
 * PNU 한 필지의 경계를 WGS84(EPSG:4326)로 받아 옵니다. 없으면 null.
 * 응답: { response: { status: "OK" | "NOT_FOUND" | "ERROR", result: { featureCollection: GeoJSON } } }
 */
export async function fetchParcelShape(pnu: string, key?: string, domain?: string, opts: HttpOptions = {}): Promise<ParcelShape | null> {
  if (!key) throw new SourceError("not_configured", SOURCE, "VWORLD_API_KEY missing");
  const url = `https://api.vworld.kr/req/data?${qs({
    service: "data", request: "GetFeature", data: "LP_PA_CBND_BUBUN", key, domain,
    attrFilter: `pnu:=:${pnu}`, geometry: "true", attribute: "true", crs: "EPSG:4326", format: "json", size: 1,
  })}`;
  const data = parseJson(`${SOURCE}.cadastral`, await getText(`${SOURCE}.cadastral`, url, opts)) as {
    response?: { status?: string; error?: { code?: string; text?: string };
      result?: { featureCollection?: { features?: { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }[] } } };
  };
  const r = data.response;
  if (!r || r.status === "NOT_FOUND") return null;
  if (r.status !== "OK") {
    const msg = `${r.error?.code ?? r.status} ${r.error?.text ?? ""}`;
    throw new SourceError(/KEY|AUTH/i.test(msg) ? "auth" : "http", `${SOURCE}.cadastral`, msg);
  }
  return parcelShapeFromGeoJson(r.result?.featureCollection?.features?.[0]);
}

/** GeoJSON Polygon/MultiPolygon (경도, 위도) → Leaflet 순서 [위도, 경도] 바깥 고리 */
export function parcelShapeFromGeoJson(f?: { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }): ParcelShape | null {
  const g = f?.geometry;
  if (!g?.coordinates) return null;
  const polys = (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []) as number[][][][];
  const rings = polys
    .map((p) => (p[0] ?? []).filter((c) => Array.isArray(c) && c.length >= 2).map((c) => [Number(c[1]), Number(c[0])] as [number, number]))
    .filter((ring) => ring.length >= 3 && ring.every(([la, ln]) => Number.isFinite(la) && Number.isFinite(ln)));
  if (!rings.length) return null;
  const pts = rings.flat();
  const lat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const props = f?.properties ?? {};
  return { rings, center: [lat, lng], jibun: typeof props.jibun === "string" ? props.jibun : typeof props.addr === "string" ? props.addr : null };
}

/**
 * 사각형 범위 안의 연속지적도 필지들 (WGS84). 지적도 CAD 내려받기용.
 * bbox = [최소 경도, 최소 위도, 최대 경도, 최대 위도]. 최대 1,000필지.
 */
export async function fetchParcelsInBox(bbox: [number, number, number, number], key?: string, domain?: string, opts: HttpOptions = {}): Promise<{ pnu: string; jibun: string | null; rings: [number, number][][] }[]> {
  if (!key) throw new SourceError("not_configured", SOURCE, "VWORLD_API_KEY missing");
  const url = `https://api.vworld.kr/req/data?${qs({
    service: "data", request: "GetFeature", data: "LP_PA_CBND_BUBUN", key, domain,
    geomFilter: `BOX(${bbox.map((v) => v.toFixed(7)).join(",")})`, geometry: "true", attribute: "true", crs: "EPSG:4326", format: "json", size: 1000,
  })}`;
  const data = parseJson(`${SOURCE}.cadastral`, await getText(`${SOURCE}.cadastral`, url, opts)) as {
    response?: { status?: string; error?: { code?: string; text?: string };
      result?: { featureCollection?: { features?: { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }[] } } };
  };
  const r = data.response;
  if (!r || r.status === "NOT_FOUND") return [];
  if (r.status !== "OK") {
    const msg = `${r.error?.code ?? r.status} ${r.error?.text ?? ""}`;
    throw new SourceError(/KEY|AUTH/i.test(msg) ? "auth" : "http", `${SOURCE}.cadastral`, msg);
  }
  return (r.result?.featureCollection?.features ?? []).flatMap((f) => {
    const shape = parcelShapeFromGeoJson(f);
    const pnu = typeof f.properties?.pnu === "string" ? f.properties.pnu : null;
    return shape && pnu ? [{ pnu, jibun: shape.jibun, rings: shape.rings }] : [];
  });
}
