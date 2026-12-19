/**
 * 국가공간정보센터 VWorld 속성 API (api.vworld.kr/ned/data)
 *  - getLandUseAttr        토지이용계획 (용도지역·지구·구역, 포함/저촉/접합)
 *  - getIndvdLandPriceAttr 개별공시지가
 *  - getLandCharacteristics 토지특성 (지목, 면적, 도로접면, 지형)
 *  - ladfrlList            토지(임야)대장 토지임야정보 (지목, 면적, 소유구분, 공유인수)
 *  - getIndvdHousingPriceAttr 개별주택가격 (단독·다가구, 토지+건물 공시가격)
 *  - getApartHousingPriceAttr 공동주택가격 (다세대 등 세대별 공시가격)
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
  terrainHeight?: string | null; // 지형높이: 평지, 완경사 …
  terrainShape?: string | null; // 지형형상: 세로장방, 부정형 …
  year: number | null;
}

/** 토지(임야)대장 — 소유자 이름·주소는 받지 않음 (소유구분과 공유인수만) */
export interface LandRegisterRecord {
  landCategory: string | null; // 지목
  area: number | null; // 면적 ㎡
  registerKind: string | null; // 토지대장 / 임야대장
  ownerKind: string | null; // 소유구분: 개인, 국유지, 시·도유지, 법인 …
  coOwners: number | null; // 공유인수
  updatedAt: string | null; // 데이터 기준일
}

/** 개별주택가격 (주택 공시가격 = 주택의 시가표준액, 지방세법 제4조 제1항) */
export interface HousePriceRecord {
  year: number | null;
  month: number | null;
  price: number | null; // 원
  landArea: number | null; // 산정대지면적
  buildingArea: number | null; // 건물산정연면적
}

/** 공동주택가격 (세대별) */
export interface ApartPriceRecord {
  year: number | null;
  complex: string | null;
  dong: string | null;
  ho: string | null;
  exclusiveArea: number | null;
  price: number | null;
}

async function call(op: string, container: string[], params: Record<string, string | number | undefined>, key: string | undefined, domain: string | undefined, opts: HttpOptions): Promise<Row[]> {
  if (!key) throw new SourceError("not_configured", SOURCE, "VWORLD_API_KEY missing");
  const url = `${BASE}/${op}?${qs({ key, domain, format: "json", numOfRows: 100, pageNo: 1, ...params })}`;
  const data = parseJson(`${SOURCE}.${op}`, await getText(`${SOURCE}.${op}`, url, opts)) as Record<string, unknown>;
  // response: { <container>: { field: [...], totalCount, resultCode, resultMsg } }  (container names vary by op)
  // known names first, then any top-level object shaped like a result box (VWorld spellings vary by op)
  const looksLikeBox = (v: unknown) => !!v && typeof v === "object" && ("field" in v || "resultCode" in v || "totalCount" in v || Object.values(v).some(Array.isArray));
  const names = [...container, ...Object.keys(data).filter((k) => !container.includes(k) && looksLikeBox(data[k]))];
  for (const c of names) {
    const box = data[c] as { field?: unknown; resultCode?: string; resultMsg?: string; [k: string]: unknown } | undefined;
    if (!looksLikeBox(box)) continue;
    if (!box) continue;
    if (box.resultCode && !["", "OK", "INFO-000"].includes(box.resultCode)) {
      const kind = /KEY|AUTH|INCORRECT_KEY|UNAVAILABLE_KEY/i.test(`${box.resultCode} ${box.resultMsg}`) ? "auth" : "http";
      throw new SourceError(kind, `${SOURCE}.${op}`, `${box.resultCode} ${box.resultMsg ?? ""}`);
    }
    // 대부분 { field: [...] }, 토지임야정보는 { ladfrlVOList: [...] } 처럼 이름을 한 번 더 씀
    const list = box.field ?? box[c] ?? Object.values(box).find(Array.isArray);
    return asArray<Row>(list);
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
    terrainHeight: str(r.tpgrphHgCodeNm),
    terrainShape: str(r.tpgrphFrmCodeNm),
    year: num(r.stdrYear),
  }));
}

export async function fetchLandRegister(pnu: string, key?: string, domain?: string, opts: HttpOptions = {}): Promise<LandRegisterRecord[]> {
  const rows = await call("ladfrlList", ["ladfrlVOList"], { pnu }, key, domain, opts);
  return rows.map((r) => ({
    landCategory: str(r.lndcgrCodeNm),
    area: num(r.lndpclAr),
    registerKind: str(r.regstrSeCodeNm),
    ownerKind: str(r.posesnSeCodeNm),
    coOwners: num(r.cnrsPsnCo),
    updatedAt: str(r.lastUpdtDt),
  }));
}

export async function fetchHousePrice(pnu: string, year: number, key?: string, domain?: string, opts: HttpOptions = {}): Promise<HousePriceRecord[]> {
  const rows = await call("getIndvdHousingPriceAttr", ["indvdHousingPrices"], { pnu, stdrYear: year }, key, domain, opts);
  return rows.map((r) => ({
    year: num(r.stdrYear),
    month: num(r.stdrMt),
    price: num(r.housePc),
    landArea: num(r.calcPlotAr ?? r.ladRegstrAr),
    buildingArea: num(r.buldCalcTotAr ?? r.buldAllTotAr),
  }));
}

export async function fetchApartPrice(pnu: string, year: number, key?: string, domain?: string, opts: HttpOptions = {}): Promise<ApartPriceRecord[]> {
  const rows = await call("getApartHousingPriceAttr", ["apartHousingPrices"], { pnu, stdrYear: year }, key, domain, opts);
  return rows.map((r) => ({
    year: num(r.stdrYear),
    complex: str(r.aphusNm),
    dong: str(r.dongNm),
    ho: str(r.hoNm),
    exclusiveArea: num(r.prvuseAr),
    price: num(r.pblntfPc),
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

/**
 * 경계 고리들의 면적(㎡). 위도·경도를 그 자리의 평면으로 펴서 신발끈 공식으로 계산.
 * 연속지적도는 측량 성과가 아니므로 참고값 — 대장 면적과 비교하는 데만 씀.
 */
export function ringsArea(rings: [number, number][][]): number {
  const R = 6371008.8;
  let total = 0;
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const lat0 = (ring.reduce((s, p) => s + p[0], 0) / ring.length) * Math.PI / 180;
    const xy = ring.map(([la, ln]) => [ln * Math.PI / 180 * R * Math.cos(lat0), la * Math.PI / 180 * R]);
    let a = 0;
    for (let i = 0; i < xy.length; i++) {
      const [x1, y1] = xy[i]!; const [x2, y2] = xy[(i + 1) % xy.length]!;
      a += x1! * y2! - x2! * y1!;
    }
    total += Math.abs(a) / 2;
  }
  return Math.round(total * 10) / 10;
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
