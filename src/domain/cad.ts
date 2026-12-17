/**
 * 지적도(연속지적도) → CAD(DXF) 변환.
 * - 좌표: VWorld가 주는 WGS84 경위도를 한국 평면직각좌표(GRS80 TM)로 변환 — 건축 도면은 미터 단위 평면좌표를 씀
 * - 출력: DXF R12(AC1009) ASCII. 한글은 \U+XXXX 로 적어 어느 CAD에서나 깨지지 않게
 * - DWG는 Autodesk 비공개 형식이라 직접 만들지 않음 → DXF를 CAD에서 열어 DWG로 저장
 * ⚠️ 연속지적도는 측량성과가 아닌 참조용 (경계 오차 수 m 가능). 도면에도 표시함.
 */

export type CadCrs = 5185 | 5186 | 5187 | 5188 | 5179;
interface TmDef { name: string; lat0: number; lon0: number; k0: number; fe: number; fn: number }
export const CRS: Record<CadCrs, TmDef> = {
  5185: { name: "GRS80 서부원점 (EPSG:5185)", lat0: 38, lon0: 125, k0: 1, fe: 200_000, fn: 600_000 },
  5186: { name: "GRS80 중부원점 (EPSG:5186)", lat0: 38, lon0: 127, k0: 1, fe: 200_000, fn: 600_000 },
  5187: { name: "GRS80 동부원점 (EPSG:5187)", lat0: 38, lon0: 129, k0: 1, fe: 200_000, fn: 600_000 },
  5188: { name: "GRS80 동해(울릉)원점 (EPSG:5188)", lat0: 38, lon0: 131, k0: 1, fe: 200_000, fn: 600_000 },
  5179: { name: "UTM-K (EPSG:5179)", lat0: 38, lon0: 127.5, k0: 0.9996, fe: 1_000_000, fn: 2_000_000 },
};

/** 경도로 고르는 지역 원점 (지적 실무: 서부 124~126, 중부 126~128, 동부 128~130, 동해 130~) */
export function autoCrs(lon: number): CadCrs {
  return lon < 126 ? 5185 : lon < 128 ? 5186 : lon < 130 ? 5187 : 5188;
}

// GRS80 타원체 (WGS84와 1mm 미만 차이)
const A = 6_378_137;
const F = 1 / 298.257222101;
const E2 = 2 * F - F * F;
const EP2 = E2 / (1 - E2);
const rad = (d: number) => (d * Math.PI) / 180;
function meridian(phi: number) {
  const e4 = E2 * E2, e6 = e4 * E2;
  return A * ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi
    - ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi)
    + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi)
    - ((35 * e6) / 3072) * Math.sin(6 * phi));
}

/** 횡메르카토르 정방향 (Snyder, Map Projections p.61). 반환 [x(동), y(북)] 미터 */
export function project(lon: number, lat: number, crs: CadCrs): [number, number] {
  const d = CRS[crs];
  const phi = rad(lat);
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const N = A / Math.sqrt(1 - E2 * sin * sin);
  const T = tan * tan;
  const C = EP2 * cos * cos;
  const Aa = rad(lon - d.lon0) * cos;
  const M = meridian(phi), M0 = meridian(rad(d.lat0));
  const x = d.fe + d.k0 * N * (Aa + ((1 - T + C) * Aa ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5) / 120);
  const y = d.fn + d.k0 * (M - M0 + N * tan * ((Aa * Aa) / 2 + ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24
    + ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6) / 720));
  return [x, y];
}

export interface CadParcel { pnu: string; jibun: string | null; rings: [number, number][][] /* [lat, lng] */ }

/** 다각형 면적 가중 중심 (라벨 위치). 퇴화하면 꼭짓점 평균 */
function centroid(ring: [number, number][]): [number, number] {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j]!, [x1, y1] = ring[i]!;
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  return [cx / (3 * a), cy / (3 * a)];
}
const area = (ring: [number, number][]) => Math.abs(ring.reduce((s, [x0, y0], i) => { const [x1, y1] = ring[(i + 1) % ring.length]!; return s + x0 * y1 - x1 * y0; }, 0)) / 2;

/** DXF 문자열: 한글 등은 \U+XXXX (R12에서도 깨지지 않음) */
function dxfText(s: string): string {
  return [...s].map((ch) => { const c = ch.codePointAt(0)!; return c < 128 ? ch : `\\U+${c.toString(16).toUpperCase().padStart(4, "0")}`; }).join("");
}
const n = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);

export interface DxfOptions { crs: CadCrs; targetPnu: string; title?: string; date?: string }

/** 연속지적도 필지들 → DXF R12. 대상 필지는 빨간 레이어, 이웃은 회색, 지번은 별도 레이어 */
export function parcelsToDxf(parcels: CadParcel[], o: DxfOptions): { dxf: string; targetAreaSqm: number | null; extent: [number, number, number, number] } {
  const L = { SITE: ["CADASTRAL_SITE", 1], NEAR: ["CADASTRAL", 8], LOT: ["LOT_NO", 7], NOTE: ["NOTE", 3] } as const;
  const out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), String(v));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let targetArea: number | null = null;
  const projected = parcels.map((p) => ({
    ...p,
    xy: p.rings.map((r) => r.map(([lat, lng]) => { const xy = project(lng, lat, o.crs); minX = Math.min(minX, xy[0]); minY = Math.min(minY, xy[1]); maxX = Math.max(maxX, xy[0]); maxY = Math.max(maxY, xy[1]); return xy; })),
  }));
  if (!projected.length) { minX = minY = maxX = maxY = 0; }

  // HEADER: 단위 m, 범위
  g(0, "SECTION"); g(2, "HEADER");
  g(9, "$ACADVER"); g(1, "AC1009");
  g(9, "$INSUNITS"); g(70, 6);
  g(9, "$EXTMIN"); g(10, n(minX)); g(20, n(minY)); g(30, "0.0");
  g(9, "$EXTMAX"); g(10, n(maxX)); g(20, n(maxY)); g(30, "0.0");
  g(0, "ENDSEC");
  // TABLES: 레이어
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, Object.keys(L).length);
  for (const [name, color] of Object.values(L)) { g(0, "LAYER"); g(2, name); g(70, 0); g(62, color); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  // ENTITIES
  g(0, "SECTION"); g(2, "ENTITIES");
  for (const p of projected) {
    const isSite = p.pnu === o.targetPnu;
    const [layer] = isSite ? L.SITE : L.NEAR;
    let biggest: [number, number][] | null = null;
    for (const ring of p.xy) {
      const pts = ring.length > 1 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1] ? ring.slice(0, -1) : ring;
      if (pts.length < 3) continue;
      if (!biggest || area(pts) > area(biggest)) biggest = pts;
      g(0, "POLYLINE"); g(8, layer); g(66, 1); g(10, "0.0"); g(20, "0.0"); g(30, "0.0"); g(70, 1);
      for (const [x, y] of pts) { g(0, "VERTEX"); g(8, layer); g(10, n(x)); g(20, n(y)); g(30, "0.0"); }
      g(0, "SEQEND"); g(8, layer);
    }
    if (biggest) {
      if (isSite) targetArea = Math.round(area(biggest) * 100) / 100;
      if (p.jibun) {
        const [cx, cy] = centroid(biggest);
        const h = isSite ? 1.5 : 1.0;
        g(0, "TEXT"); g(8, L.LOT[0]); g(10, n(cx)); g(20, n(cy)); g(30, "0.0"); g(40, h); g(1, dxfText(p.jibun));
        g(72, 1); g(11, n(cx)); g(21, n(cy)); g(31, "0.0"); g(73, 2);
      }
    }
  }
  // 안내 문구 (도면 아래)
  const notes = [
    o.title ?? "",
    `${CRS[o.crs].name} / 단위 m${o.date ? ` / ${o.date} 받음` : ""}`,
    "출처: 국토교통부 VWorld 연속지적도 (LP_PA_CBND_BUBUN)",
    "연속지적도는 측량성과가 아닌 참조용입니다. 경계는 지적측량으로 확인하세요.",
  ].filter(Boolean);
  notes.forEach((t, i) => { g(0, "TEXT"); g(8, L.NOTE[0]); g(10, n(minX)); g(20, n(minY - 4 - i * 2.2)); g(30, "0.0"); g(40, 1.2); g(1, dxfText(t)); });
  g(0, "ENDSEC"); g(0, "EOF");
  return { dxf: out.join("\r\n") + "\r\n", targetAreaSqm: targetArea, extent: [minX, minY, maxX, maxY] };
}

/** GeoJSON (WGS84, 경도·위도 순) — GIS·QGIS용 */
export function parcelsToGeoJson(parcels: CadParcel[], targetPnu: string) {
  return {
    type: "FeatureCollection",
    features: parcels.map((p) => ({
      type: "Feature",
      properties: { pnu: p.pnu, jibun: p.jibun, target: p.pnu === targetPnu },
      geometry: { type: "MultiPolygon", coordinates: p.rings.map((r) => [r.map(([lat, lng]) => [lng, lat])]) },
    })),
  };
}
