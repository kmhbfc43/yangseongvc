/**
 * Public registry data → prefilled eligibility check.
 * Pure (no I/O). Every prefilled value carries its source and whether an architect must
 * confirm it. Nothing here decides eligibility on its own: checkEligibility() still does.
 */
import type { ExposAreaRecord, FloorRecord, HubHousePriceRecord, TitleRecord, ZoneRecord } from "@/integrations/buildingHub";
import type { ApartPriceRecord, HousePriceRecord, LandCharacteristicsRecord, LandPriceRecord, LandRegisterRecord, LandUseRecord } from "@/integrations/vworld";
import type { Parcel } from "@/integrations/juso";
import type { BuildingType, EligibilityInput, ExclusionZone } from "./eligibility";

export type SourceKey =
  | "hub.title" | "hub.recap" | "hub.floors" | "hub.exposArea" | "hub.zones"
  | "vworld.landUse" | "vworld.landPrice" | "vworld.landChar"
  // 현장조사 전 일괄 불러오기에서만 조회 (사건 화면)
  | "vworld.landRegister" | "vworld.housePrice" | "vworld.apartPrice" | "hub.housePrice" | "vworld.cadastral";

/** 연속지적도 경계에서 계산한 값 (좌표 전체는 저장하지 않음 — 지도는 필지 번호로 다시 그림) */
export interface ParcelGeo {
  center: [number, number]; // [위도, 경도]
  area: number; // ㎡, 참고값
  jibun: string | null;
}

export interface SourceStatus {
  status: "ok" | "empty" | "error" | "skipped";
  error?: string; // SourceError kind + message
  count?: number;
  fetchedAt: string;
}

export interface RegistryProfile {
  parcel: Parcel;
  fetchedAt: string;
  sources: Partial<Record<SourceKey, SourceStatus>>;
  titles: TitleRecord[];
  recap: TitleRecord[];
  floors: FloorRecord[];
  exposAreas: ExposAreaRecord[];
  hubZones: ZoneRecord[];
  landUse: LandUseRecord[];
  landPrices: LandPriceRecord[];
  landChar: LandCharacteristicsRecord[];
  /* 일괄 불러오기 (예전 스냅샷에는 없음) */
  landRegister?: LandRegisterRecord[];
  housePrices?: HousePriceRecord[];
  apartPrices?: ApartPriceRecord[];
  hubHousePrices?: HubHousePriceRecord[];
  parcelGeo?: ParcelGeo | null;
}

export interface PrefilledField<T = unknown> {
  key: string;
  label: string;
  value: T;
  source: string; // human-readable: "건축물대장 표제부", "토지이용계획(VWorld)"
  /** true = the architect must confirm or replace on site (e.g. legal area before violation) */
  needsConfirmation: boolean;
  note?: string;
}

export interface Prefill {
  eligibility: Partial<EligibilityInput>;
  fields: PrefilledField[];
  /** Things the architect should look at; never auto-decided */
  reviewHints: string[];
  /** Values for the 별지 forms and the estimate (not eligibility) */
  forms: {
    jibunAddr: string;
    roadAddr: string;
    sidoName: string;
    sigunguName: string;
    siteArea: number | null;
    legalFloorArea: number | null;
    structure: string | null;
    mainPurpose: string | null;
    floors: string | null;
    zoneText: string | null;
    useApprovalDate: string | null;
    households: number | null;
    families: number | null;
    units: number | null;
    parkingSpaces: number | null;
    height: number | null;
    seismicDesign: boolean | null;
    registerDataDate: string | null;
  };
  estimateHints: {
    landPricePerSqm: number | null;
    landPriceYear: number | null;
    roadSide: string | null;
  };
  /** Completeness 0–1: share of the key fields we could fill */
  completeness: number;
}

/* ── classification tables (reviewed by the architect, change here) ───────── */

const RESIDENTIAL = /주택|다세대|다가구|공동주택|아파트|연립/;

export function classifyPurpose(main: string | null, etc: string | null): { type: BuildingType | null; hint?: string } {
  const s = `${main ?? ""} ${etc ?? ""}`;
  if (/다세대/.test(s)) return { type: "multi_unit" };
  if (/다가구/.test(s)) return { type: "multi_household" };
  // 건축법 시행령 별표 1: 단독주택에는 단독주택·다중주택·다가구주택·공관이 있고, 대장에 「농가주택」 등으로 적힌 집도 단독주택
  if (/단독주택|다중주택|농가주택|농어가주택|전원주택|공관/.test(s)) return { type: "detached" };
  if (/아파트|연립/.test(s)) return { type: null, hint: `주용도 '${main}' — 공동주택 중 다세대주택만 대상 (제3조 제1항 제1호)` };
  if (/근린생활/.test(s))
    return { type: null, hint: `주용도 '${main}' — 근생 허가 후 주택으로 사용했다면 제3조 제1항 제3호 대상 여부 확인 (실제 사용 형태로 유형 선택)` };
  return { type: null, hint: `주용도 '${main ?? "미확인"}' — 주거용 특정건축물인지 확인` };
}

/** Strong matches: the parcel is IN the zone ("포함"). Partial overlap ("저촉") becomes a hint. */
const ZONE_PATTERNS: [RegExp, ExclusionZone][] = [
  [/개발제한구역/, "greenbelt"],
  [/접도구역/, "road_side_zone"],
  [/보전산지|공익용산지|임업용산지/, "protected_forest"],
  [/군사기지|군사시설|통제보호구역|제한보호구역/, "military_protection"],
  [/도시개발구역/, "urban_development_zone"],
  [/정비구역|재개발구역|재건축구역|주거환경개선지구|재정비촉진/, "redevelopment_zone"],
];
const PLANNING_FACILITY = /대로|중로|소로|광로|도로|공원|녹지|학교|주차장|광장|유원지|하천|철도/;
const DISASTER = /재해위험|자연재해|상습/;

/* ── main mapper ────────────────────────────────────────────────────────── */

export function prefillFromRegistry(p: RegistryProfile): Prefill {
  const fields: PrefilledField[] = [];
  const hints: string[] = [];
  const elig: Partial<EligibilityInput> = {};
  const add = <T>(f: PrefilledField<T>) => fields.push(f as PrefilledField);

  // which 표제부 is "the building"
  const mains = p.titles.filter((t) => t.isMain);
  if (mains.length > 1) hints.push(`한 필지에 주건축물이 ${mains.length}동 있습니다 — 대상 동을 선택하세요.`);
  const main = [...(mains.length ? mains : p.titles)].sort((a, b) => (b.totalFloorArea ?? 0) - (a.totalFloorArea ?? 0))[0] ?? null;
  if (!main) hints.push("건축물대장 표제부를 찾지 못했습니다 — 무허가 건축물이거나 지번이 다를 수 있습니다. 세움터에서 직접 확인하세요.");

  // 1) building type
  if (main) {
    const c = classifyPurpose(main.mainPurpose, main.etcPurpose);
    if (c.type) {
      elig.buildingType = c.type;
      add({ key: "buildingType", label: "건축물 유형", value: c.type, source: "건축물대장 표제부 주용도", needsConfirmation: false, note: main.mainPurpose ?? undefined });
    }
    if (c.hint) hints.push(c.hint);
    if (main.registerKind === "collective" && c.type === "multi_household")
      hints.push("집합건축물대장인데 주용도가 다가구주택입니다 — 대장 구분을 확인하세요.");
  }

  // 2) floor areas (legal, before violation)
  const legalTotal = p.recap[0]?.totalFloorArea ?? main?.totalFloorArea ?? null;
  if (legalTotal != null) {
    elig.totalFloorArea = legalTotal;
    add({
      key: "totalFloorArea", label: "연면적(적법)", value: legalTotal, source: p.recap.length ? "건축물대장 총괄표제부" : "건축물대장 표제부",
      needsConfirmation: true, note: "위반면적을 더한 실제 연면적으로 확정",
    });
  }
  const countedFloors = p.floors.filter((f) => !f.excludedFromTotal);
  const floorTotal = countedFloors.reduce((s, f) => s + (f.area ?? 0), 0);
  if (countedFloors.length && floorTotal > 0) {
    const resi = countedFloors.filter((f) => RESIDENTIAL.test(`${f.mainPurpose ?? ""} ${f.etcPurpose ?? ""}`)).reduce((s, f) => s + (f.area ?? 0), 0);
    const base = legalTotal ?? floorTotal;
    const resiScaled = Math.round(resi * (base / floorTotal) * 100) / 100;
    elig.residentialFloorArea = resiScaled;
    add({
      key: "residentialFloorArea", label: "주거용 면적(적법)", value: resiScaled, source: "건축물대장 층별개요",
      needsConfirmation: true, note: `주거 ${Math.round((resi / floorTotal) * 1000) / 10}% — 위반 부분 용도 반영 필요`,
    });
  } else if (main) {
    hints.push("층별개요가 없어 주거 비율을 계산하지 못했습니다.");
  }

  // 3) per-unit exclusive areas (다세대)
  const unitMap = new Map<string, number>();
  for (const e of p.exposAreas) {
    if (!e.exclusive || e.area == null) continue;
    if (!RESIDENTIAL.test(`${e.mainPurpose ?? ""} ${e.etcPurpose ?? ""}`)) continue;
    const k = [e.dongName, e.unitName].filter(Boolean).join(" ") || `${e.floorNo ?? "?"}층`;
    unitMap.set(k, Math.round(((unitMap.get(k) ?? 0) + e.area) * 100) / 100);
  }
  if (unitMap.size) {
    const units = [...unitMap].map(([unit, area]) => ({ unit, area }));
    elig.unitExclusiveAreas = units;
    add({
      key: "unitExclusiveAreas", label: "세대별 전용면적(적법)", value: units, source: "건축물대장 전유공용면적",
      needsConfirmation: true, note: "각 세대의 실측 위반면적(확장 발코니 포함)을 더해 85㎡ 판단",
    });
    const already = units.filter((u) => u.area > 85);
    if (already.length) hints.push(`대장상 이미 85㎡ 초과 세대: ${already.map((u) => u.unit).join(", ")}`);
  } else if (elig.buildingType === "multi_unit") {
    hints.push("다세대주택인데 전유부 면적을 찾지 못했습니다 — 세대별 면적을 직접 입력하세요.");
  }

  // 4) exclusion zones from 토지이용계획 + 대장 지역지구
  const zoneNames = [
    ...p.landUse.map((z) => ({ name: z.name, relation: z.relation, src: "토지이용계획(VWorld)" })),
    ...p.hubZones.filter((z) => z.name).map((z) => ({ name: z.name!, relation: "included" as const, src: "건축물대장 지역지구구역" })),
  ];
  const zones = new Map<ExclusionZone, string>();
  for (const z of zoneNames) {
    if (z.relation === "adjacent") continue;
    const hit = ZONE_PATTERNS.find(([re]) => re.test(z.name));
    if (hit) {
      if (z.relation === "included") zones.set(hit[1], `${z.name} (${z.src})`);
      else hints.push(`${z.name}에 일부 저촉 — 건축물이 구역 안에 있는지 확인 (제3조 제2항)`);
      continue;
    }
    if (z.relation === "conflicting" && PLANNING_FACILITY.test(z.name))
      hints.push(`도시·군계획시설 '${z.name}' 저촉 — 대상 부지가 시설 부지에 해당하는지 확인 (제3조 제2항 제1호)`);
    if (DISASTER.test(z.name)) hints.push(`'${z.name}' — 상습재해구역 등(대통령령) 해당 여부 확인`);
  }
  if (zones.size) {
    elig.zones = [...zones.keys()].map((zone) => ({ zone }));
    add({
      key: "zones", label: "적용 제외 구역", value: [...zones.values()], source: "토지이용계획 / 건축물대장",
      needsConfirmation: true, note: "지정 전 건축 등 예외에 해당하면 '예외 주장'으로 표시",
    });
  }
  const zoneText = [...new Set(zoneNames.filter((z) => z.relation !== "adjacent").map((z) => z.name))].join(", ") || null;

  // 5) land: road frontage, price
  const lc = [...p.landChar].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))[0] ?? null;
  const roadSide = lc?.roadSide ?? null;
  if (roadSide === "맹지") hints.push("토지특성상 '맹지'(도로 접면 없음) — 제6조 제1항 제2호 도로 요건 확인");
  else if (roadSide && /세로\(불\)/.test(roadSide)) hints.push(`도로접면 '${roadSide}' — 자동차 통행이 어려운 좁은 도로, 실측 도로 폭 확인 (3m 기준)`);
  const lp = [...p.landPrices].filter((x) => x.pricePerSqm != null).sort((a, b) => (b.year ?? 0) - (a.year ?? 0))[0] ?? null;

  // completeness over the fields that drive eligibility
  const keys: (keyof EligibilityInput)[] = ["buildingType", "totalFloorArea", "residentialFloorArea"];
  if (elig.buildingType === "multi_unit") keys.push("unitExclusiveAreas");
  const completeness = Math.round((keys.filter((k) => elig[k] != null).length / keys.length) * 100) / 100;

  for (const [k, s] of Object.entries(p.sources)) {
    if (s?.status === "error") hints.push(`${SOURCE_LABEL[k as SourceKey]} 조회 실패 (${s.error}) — 해당 항목은 직접 입력하세요.`);
  }

  return {
    eligibility: elig,
    fields,
    reviewHints: [...new Set(hints)],
    forms: {
      jibunAddr: main?.jibunAddr ?? p.parcel.jibunAddr,
      roadAddr: main?.roadAddr ?? p.parcel.roadAddr,
      sidoName: p.parcel.sidoName,
      sigunguName: p.parcel.sigunguName,
      siteArea: main?.siteArea ?? lc?.area ?? null,
      legalFloorArea: legalTotal,
      structure: main ? joinDistinct(main.structure, main.etcStructure) : null,
      mainPurpose: main ? [main.mainPurpose, main.etcPurpose].filter(Boolean).join(" / ") || null : null,
      floors: main ? `지상 ${main.floorsAbove ?? "?"}층${main.floorsBelow ? `, 지하 ${main.floorsBelow}층` : ""}` : null,
      zoneText,
      useApprovalDate: main?.useApprovalDate ?? null,
      households: main?.households ?? null,
      families: main?.families ?? null,
      units: main?.units ?? null,
      parkingSpaces: main?.parkingSpaces ?? null,
      height: main?.height ?? null,
      seismicDesign: main?.seismicDesign ?? null,
      registerDataDate: main?.registerDataDate ?? null,
    },
    estimateHints: { landPricePerSqm: lp?.pricePerSqm ?? null, landPriceYear: lp?.year ?? null, roadSide },
    completeness,
  };
}

/** "철근콘크리트구조" + "철근콘크리트조" → one value; different values are joined */
function joinDistinct(a: string | null, b: string | null): string | null {
  const stem = (x: string) => x.replace(/\s/g, "").replace(/(구조|조)$/, "");
  if (a && b && stem(a) === stem(b)) return a;
  return [a, b].filter(Boolean).join(", ") || null;
}

export const SOURCE_LABEL: Record<SourceKey, string> = {
  "hub.title": "건축물대장 표제부",
  "hub.recap": "건축물대장 총괄표제부",
  "hub.floors": "건축물대장 층별개요",
  "hub.exposArea": "건축물대장 전유공용면적",
  "hub.zones": "건축물대장 지역지구구역",
  "vworld.landUse": "토지이용계획",
  "vworld.landPrice": "개별공시지가",
  "vworld.landChar": "토지특성",
  "vworld.landRegister": "토지(임야)대장",
  "vworld.housePrice": "개별주택가격",
  "vworld.apartPrice": "공동주택가격",
  "hub.housePrice": "건축물대장 주택가격",
  "vworld.cadastral": "연속지적도",
};
