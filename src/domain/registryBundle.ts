/**
 * 현장조사 전 「공공자료 일괄 불러오기」 결과를 다섯 묶음으로 정리합니다.
 *   건축물 · 토지 · 토지이용규제 · 공간정보 · 과세
 * Pure (no I/O). 값은 보여 주기만 하고 판단하지 않습니다: 서로 다른 자료가 어긋나면
 * 확인할 점(hints)으로 남기고, 결정은 건축사가 합니다.
 */
import type { Prefill, RegistryProfile, SourceKey, SourceStatus } from "./registry";
import { SOURCE_LABEL } from "./registry";
import { josa } from "@/josa";
import type { BuildingBefore } from "./legalizationPlan";

export type BundleKey = "building" | "land" | "landUse" | "spatial" | "tax";

export interface BundleRow {
  label: string;
  value: string;
  source: string;
  /** 다른 자료와 어긋나거나 현장에서 확인할 값 */
  warn?: boolean;
  note?: string;
}

export interface BundleSection {
  key: BundleKey;
  title: string;
  /** ok: 모두 받음 · partial: 일부 실패 · empty: 자료 없음 · error: 모두 실패 · skipped: 키 없음/조회 안 함 */
  status: "ok" | "partial" | "empty" | "error" | "skipped";
  sources: { key: SourceKey; label: string; status: SourceStatus["status"] | "missing"; error?: string; count?: number }[];
  rows: BundleRow[];
  /** 어긋나거나 현장에서 볼 것 (경고) */
  hints: string[];
  /** 늘 붙는 안내 (경고 아님) */
  notes: string[];
  links: { label: string; href: string }[];
}

export interface RegistryBundle {
  fetchedAt: string;
  pnu: string;
  /** 변경 전 개요 (양성화 내역의 기준). 대장이 없으면 null */
  before?: BuildingBefore | null;
  sections: BundleSection[];
}

const SECTION_SOURCES: Record<BundleKey, SourceKey[]> = {
  building: ["hub.title", "hub.recap", "hub.floors", "hub.exposArea", "hub.zones"],
  land: ["vworld.landRegister", "vworld.landChar"],
  landUse: ["vworld.landUse", "hub.zones"],
  spatial: ["vworld.cadastral"],
  tax: ["vworld.landPrice", "vworld.housePrice", "vworld.apartPrice", "hub.housePrice"],
};
const TITLES: Record<BundleKey, string> = { building: "건축물", land: "토지", landUse: "토지이용규제", spatial: "공간정보", tax: "과세" };

/* ── 표시 형식 ── */
const n2 = (v: number) => v.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const sqm = (v: number | null | undefined) => (v == null ? null : `${n2(v)}㎡`);
const won = (v: number | null | undefined) => (v == null ? null : `${Math.round(v).toLocaleString("ko-KR")}원`);
const pct = (v: number | null | undefined) => (v == null ? null : `${n2(v)}%`);
const date = (v: string | null | undefined) => (v ? v.replace(/^(\d{4})-?(\d{2})-?(\d{2}).*$/, "$1.$2.$3") : null);
const latest = <T extends { year: number | null }>(xs: T[] | undefined) => [...(xs ?? [])].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))[0] ?? null;

function sectionStatus(list: BundleSection["sources"]): BundleSection["status"] {
  const st = list.map((s) => s.status);
  if (st.every((s) => s === "skipped" || s === "missing")) return "skipped";
  if (st.includes("ok")) return st.includes("error") ? "partial" : "ok";
  if (st.includes("error")) return "error";
  return "empty";
}

export function registryBundle(p: RegistryProfile, prefill: Prefill): RegistryBundle {
  const rowsOf = () => [] as BundleRow[];
  const push = (rows: BundleRow[], label: string, value: string | null | undefined, source: string, extra: Partial<BundleRow> = {}) => {
    if (value != null && value !== "") rows.push({ label, value, source, ...extra });
  };
  const f = prefill.forms;

  /* 건축물 */
  const b = rowsOf(); const bh: string[] = [];
  const mains = p.titles.filter((t) => t.isMain);
  const main = [...(mains.length ? mains : p.titles)].sort((x, y) => (y.totalFloorArea ?? 0) - (x.totalFloorArea ?? 0))[0] ?? null;
  const T = "건축물대장 표제부";
  if (main) {
    push(b, "대장 구분", main.registerKind === "collective" ? "집합건축물" : main.registerKind === "general" ? "일반건축물" : null, T);
    push(b, "주용도", f.mainPurpose, T);
    push(b, "구조", f.structure, T);
    push(b, "층수", f.floors, T);
    push(b, "연면적(적법)", sqm(f.legalFloorArea), p.recap.length ? "총괄표제부" : T, { note: "위반 부분 면적은 현장조사에서 더함" });
    push(b, "건축면적", sqm(main.buildingArea), T);
    push(b, "대지면적", sqm(main.siteArea), T);
    push(b, "건폐율 · 용적률", [pct(main.bcr), pct(main.far)].filter(Boolean).join(" · ") || null, T);
    push(b, "높이", main.height != null ? `${n2(main.height)}m` : null, T);
    push(b, "세대 · 가구 · 호", [main.households ? `${main.households}세대` : null, main.families ? `${main.families}가구` : null, main.units ? `${main.units}호` : null].filter(Boolean).join(" · ") || null, T);
    push(b, "주차", main.parkingSpaces != null ? `${main.parkingSpaces}대` : null, T);
    push(b, "허가 · 착공 · 사용승인", [date(main.permitDate), date(main.startDate), date(main.useApprovalDate)].map((d) => d ?? "-").join(" · "), T);
    const extra = p.titles.length - 1;
    if (extra > 0) push(b, "같은 필지의 다른 동", `${extra}동 (주건축물 ${mains.length}동)`, T);
  }
  const floors = p.floors.filter((x) => x.area != null);
  if (floors.length) {
    const lines = floors.slice(0, 12).map((x) => `${x.floorLabel ?? `${x.underground ? "지하" : ""}${x.floorNo ?? "?"}층`} ${x.mainPurpose ?? x.etcPurpose ?? ""} ${sqm(x.area)}${x.excludedFromTotal ? " (연면적 제외)" : ""}`.replace(/\s+/g, " ").trim());
    if (floors.length > 12) lines.push(`외 ${floors.length - 12}개 층`);
    push(b, "층별개요", lines.join("\n"), "건축물대장 층별개요");
  }
  const units = new Set(p.exposAreas.filter((e) => e.exclusive).map((e) => `${e.dongName ?? ""} ${e.unitName ?? e.floorNo ?? ""}`));
  if (units.size) push(b, "전유부", `${units.size}세대(호)`, "건축물대장 전유공용면적", { note: "세대별 면적은 현장조사 화면에 채워짐" });
  if (!main && p.sources["hub.title"]?.status !== "error" && p.sources["hub.title"]?.status !== "skipped")
    bh.push("건축물대장이 없습니다 — 무허가 건축물이거나 지번이 다를 수 있습니다. 세움터에서 확인하세요.");

  /* 토지 */
  const l = rowsOf(); const lh: string[] = [];
  const reg = p.landRegister?.[0] ?? null;
  const lc = latest(p.landChar);
  const RG = "토지(임야)대장";
  if (reg) {
    push(l, "지목", reg.landCategory, RG);
    push(l, "면적", sqm(reg.area), RG);
    push(l, "대장 구분", reg.registerKind, RG);
    push(l, "소유 구분", reg.ownerKind, RG, { note: "소유자 이름·주소는 불러오지 않음" });
    push(l, "공유인수", reg.coOwners == null ? null : reg.coOwners === 0 ? "없음" : `${reg.coOwners}명`, RG, reg.coOwners != null && reg.coOwners > 1 ? { warn: true } : {});
    push(l, "자료 기준일", date(reg.updatedAt), RG);
  }
  if (lc) {
    const LC = `토지특성${lc.year ? ` (${lc.year})` : ""}`;
    if (!reg) { push(l, "지목", lc.landCategory, LC); push(l, "면적", sqm(lc.area), LC); }
    push(l, "토지이용상황", lc.useSituation, LC);
    push(l, "도로접면", lc.roadSide, LC, lc.roadSide && /맹지|세로\(불\)/.test(lc.roadSide) ? { warn: true } : {});
    push(l, "지형", [lc.terrainHeight, lc.terrainShape].filter(Boolean).join(" · ") || null, LC);
  }
  const landArea = reg?.area ?? lc?.area ?? null;
  const cat = reg?.landCategory ?? lc?.landCategory ?? null;
  if (cat && !/^대$|대지/.test(cat)) lh.push(`지목이 '${cat}'입니다 — 대지가 아닌 땅의 건축물이면 지목 변경·농지·산지 전용 여부를 확인하세요.`);
  if (main?.siteArea != null && landArea != null && Math.abs(main.siteArea - landArea) > 0.5)
    lh.push(`대지면적이 다릅니다: 건축물대장 ${sqm(main.siteArea)}, ${reg ? "토지대장" : "토지특성"} ${sqm(landArea)} — 여러 필지에 걸친 건축물이거나 분할·합병 이력이 있는지 확인하세요.`);
  if (reg?.coOwners != null && reg.coOwners > 1) lh.push(`공유 토지(${reg.coOwners}명)입니다 — 대지 사용 권리(공유자 동의 등)를 확인하세요.`);
  if (reg?.ownerKind && /국유|공유|도유|시유|군유|구유/.test(reg.ownerKind)) lh.push(`소유 구분이 '${reg.ownerKind}'입니다 — 국·공유지 점용·매수 등 대지 사용 권리를 확인하세요.`);
  if (lc?.roadSide === "맹지") lh.push("토지특성상 '맹지'(도로에 접하지 않음) — 도로 요건을 현장에서 확인하세요.");
  else if (lc?.roadSide && /세로\(불\)/.test(lc.roadSide)) lh.push(`도로접면 '${lc.roadSide}' — 자동차 통행이 어려운 좁은 도로입니다. 실제 도로 폭을 재세요.`);

  /* 토지이용규제 */
  const u = rowsOf(); const uh: string[] = [];
  const LU = "토지이용계획";
  const rel = { included: "포함", conflicting: "저촉", adjacent: "접합" } as const;
  const isUseArea = (n: string) => /(주거|상업|공업|녹지|관리|농림|자연환경보전)지역$/.test(n);
  const useAreas = p.landUse.filter((z) => isUseArea(z.name) && z.relation !== "adjacent").map((z) => z.name);
  push(u, "용도지역", [...new Set(useAreas)].join(", ") || null, LU);
  const others = (r: "included" | "conflicting" | "adjacent") => [...new Set(p.landUse.filter((z) => z.relation === r && !isUseArea(z.name)).map((z) => z.name))];
  push(u, "지역·지구 등 (포함)", others("included").join("\n") || null, LU);
  push(u, "지역·지구 등 (저촉)", others("conflicting").join("\n") || null, LU, others("conflicting").length ? { warn: true, note: "필지 일부에 걸침" } : {});
  push(u, "접합", others("adjacent").join(", ") || null, LU, { note: "필지 경계에 닿음 — 보통 해당 없음" });
  const unk = [...new Set(p.landUse.filter((z) => z.relation == null && !isUseArea(z.name)).map((z) => z.name))];
  push(u, "지역·지구 등", unk.join("\n") || null, LU);
  const hz = [...new Set(p.hubZones.map((z) => [...new Set([z.name, z.etc].filter(Boolean))].join(" ")).filter(Boolean))];
  push(u, "대장에 적힌 지역·지구", hz.join(", ") || null, "건축물대장 지역지구구역");
  const exclusion = prefill.fields.find((x) => x.key === "zones");
  if (exclusion) push(u, "적용 제외 구역 후보", (exclusion.value as string[]).join("\n"), exclusion.source, { warn: true, note: exclusion.note });
  uh.push(...prefill.reviewHints.filter((h) => /저촉|구역|재해|지구/.test(h) && !/조회 실패/.test(h)));
  const un = ["지역·지구 안에서의 행위제한(건축 가능 여부, 조례로 정한 건폐율·용적률)은 토지이음에서 확인하세요."];

  /* 공간정보 */
  const g = rowsOf(); const gh: string[] = [];
  const geo = p.parcelGeo ?? null;
  const CD = "연속지적도";
  push(g, "필지 번호(PNU)", p.parcel.pnu, "도로명주소·법정동 코드");
  if (geo) {
    push(g, "지번", geo.jibun, CD);
    push(g, "중심 좌표", `${geo.center[0].toFixed(6)}, ${geo.center[1].toFixed(6)}`, CD, { note: "위도, 경도 (WGS84)" });
    push(g, "경계 면적(참고)", sqm(geo.area), CD, { note: "지적도 경계로 계산 — 측량 면적 아님" });
    if (landArea != null && landArea > 0 && Math.abs(geo.area - landArea) / landArea > 0.05)
      gh.push(`지적도 경계 면적(${sqm(geo.area)})이 ${reg ? "토지대장" : "토지특성"} 면적(${sqm(landArea)})과 ${Math.round((Math.abs(geo.area - landArea) / landArea) * 100)}% 다릅니다 — 경계는 참고용이고 면적은 대장을 따릅니다. 현장 경계를 확인하세요.`);
  }

  /* 과세 */
  const x = rowsOf(); const xh: string[] = [];
  const lp = latest(p.landPrices.filter((r) => r.pricePerSqm != null));
  if (lp) {
    push(x, "개별공시지가", `${won(lp.pricePerSqm)}/㎡`, `개별공시지가${lp.year ? ` (${lp.year}년${lp.month ? ` ${lp.month}월` : ""})` : ""}`, { note: "현장조사의 위치지수에 씀" });
    if (landArea != null) push(x, "토지 공시가격(참고)", won(lp.pricePerSqm! * landArea), "공시지가 × 토지 면적", { note: `${won(lp.pricePerSqm)} × ${sqm(landArea)}` });
  }
  const hp = latest(p.housePrices?.filter((r) => r.price != null));
  if (hp) push(x, "개별주택가격", won(hp.price), `개별주택가격${hp.year ? ` (${hp.year}년)` : ""}`, { note: [hp.landArea != null ? `산정 대지 ${sqm(hp.landArea)}` : null, hp.buildingArea != null ? `산정 연면적 ${sqm(hp.buildingArea)}` : null].filter(Boolean).join(" · ") || undefined });
  const ap = (p.apartPrices ?? []).filter((r) => r.price != null);
  if (ap.length) {
    const y = Math.max(...ap.map((r) => r.year ?? 0));
    // 같은 해에 같은 세대가 여러 번 오는 경우가 있어 동·호마다 하나만 (실호출: 12세대에 36건)
    const seen = new Map<string, (typeof ap)[number]>();
    for (const r of ap.filter((r) => (r.year ?? 0) === y)) {
      const k = `${r.dong ?? ""}|${r.ho ?? ""}|${r.exclusiveArea ?? ""}`;
      if (!seen.has(k)) seen.set(k, r);
    }
    const cur = [...seen.values()].sort((a, b) => `${a.dong ?? ""}`.localeCompare(`${b.dong ?? ""}`) || `${a.ho ?? ""}`.localeCompare(`${b.ho ?? ""}`, "ko", { numeric: true }));
    const prices = cur.map((r) => r.price!);
    const lines = cur.slice(0, 20).map((r) => `${[r.dong, r.ho].filter(Boolean).join(" ") || "-"} ${r.exclusiveArea != null ? sqm(r.exclusiveArea) : ""} ${won(r.price)}`.replace(/\s+/g, " ").trim());
    if (cur.length > 20) lines.push(`외 ${cur.length - 20}세대`);
    push(x, "공동주택가격", `${cur.length}세대 · ${won(Math.min(...prices))} ~ ${won(Math.max(...prices))}\n${lines.join("\n")}`, `공동주택가격${y ? ` (${y}년)` : ""}`);
  }
  const hh = (p.hubHousePrices ?? []).filter((r) => r.price != null).sort((a, b) => (b.baseDate ?? "").localeCompare(a.baseDate ?? ""));
  if (hh.length && !hp && !ap.length) push(x, "주택가격", won(hh[0]!.price), `건축물대장 주택가격${hh[0]!.baseDate ? ` (${date(hh[0]!.baseDate)})` : ""}`);
  const xn: string[] = [];
  if (hp || ap.length || hh.length)
    xn.push("주택 공시가격은 대장에 있는 적법 부분과 토지를 합한 값입니다. 위반 부분의 시가표준액은 현장조사에서 지수표로 따로 계산합니다 (참고용).");

  const make = (key: BundleKey, rows: BundleRow[], hints: string[], links: BundleSection["links"] = [], notes: string[] = []): BundleSection => {
    const sources = SECTION_SOURCES[key].map((k) => {
      const s = p.sources[k];
      return { key: k, label: SOURCE_LABEL[k], status: s?.status ?? ("missing" as const), ...(s?.error ? { error: s.error } : {}), ...(s?.count != null ? { count: s.count } : {}) };
    });
    for (const s of sources) if (s.status === "error") hints.push(`${josa(s.label, "을/를")} 불러오지 못했습니다 — 해당 항목은 직접 확인하세요.`);
    return { key, title: TITLES[key], status: sectionStatus(sources), sources, rows, hints: [...new Set(hints)], notes, links };
  };

  const pnu = p.parcel.pnu;
  const addr = p.parcel.roadAddr || p.parcel.jibunAddr;
  const before: BuildingBefore | null = main ? {
    totalFloorArea: f.legalFloorArea ?? main.totalFloorArea,
    farFloorArea: null,
    buildingArea: main.buildingArea,
    siteArea: main.siteArea ?? landArea,
    floorsAbove: main.floorsAbove,
    floorsBelow: main.floorsBelow,
    structure: f.structure ?? main.structure,
    mainPurpose: f.mainPurpose ?? main.mainPurpose,
    bcr: main.bcr,
    far: main.far,
  } : null;
  return {
    fetchedAt: p.fetchedAt,
    pnu,
    before,
    sections: [
      make("building", b, bh, [{ label: "세움터", href: "https://www.eais.go.kr/" }]),
      make("land", l, lh),
      make("landUse", u, uh, /^\d{19}$/.test(pnu) ? [{ label: "토지이음 토지이용계획·행위제한", href: eumLink(pnu) }] : [], un),
      make("spatial", g, gh, geo ? [
        { label: "카카오맵", href: `https://map.kakao.com/link/map/${encodeURIComponent(addr || pnu)},${geo.center[0]},${geo.center[1]}` },
        { label: "로드뷰", href: `https://map.kakao.com/link/roadview/${geo.center[0]},${geo.center[1]}` },
      ] : []),
      make("tax", x, xh, [], xn),
    ],
  };
}

/** 토지이음 토지이용계획 열람 (필지 번호로 바로 열림) */
export function eumLink(pnu: string) {
  return `https://www.eum.go.kr/web/ar/lu/luLandDet.jsp?isNoScr=script&mode=search&pnu=${pnu}`;
}
