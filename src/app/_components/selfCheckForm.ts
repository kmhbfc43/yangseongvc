/**
 * The calculator's raw form, saved with a case so a 건축사 (or the citizen's own self-check)
 * can be reopened exactly as it was entered. Computed money figures are never part of it —
 * the server always recomputes from the eligibility/estimate inputs.
 */
import type { BuildingType, ExclusionZone } from "@/domain/eligibility";
import type { PlanItem } from "@/domain/legalizationPlan";
import { ADJUST_KEYS, STRUCTURES, USAGES, type AdjustKey, type StructureKey, type UsageKey } from "@/domain/stdValueTables";

export type YNU = "yes" | "no" | "unknown";
export type Kind = "unpermitted" | "bcr_excess" | "far_excess" | "unreported" | "other";
export type LandRight = "owned" | "consent" | "public_land_ok" | "none" | "unknown";

export interface Violation {
  id: string; label: string; kind: Kind; area: string; residential: boolean; createsFloorArea: boolean; previouslyPenalized: boolean; unit: string;
  /** 지수표 계산: 이 부분의 구조·증축 연도 (비우면 건물과 같음), 직접 고친 지수 */
  structure: StructureKey | ""; builtYear: string; ov: { structure: string; residual: string };
  /** 이 부분 용도가 건물과 다를 때 (예: 마당의 무허가 창고). 비우면 건물과 같음 */
  usage: UsageKey | "";
  /** 변경 후 개요용: 위치(층), 건축면적 증가, 층수 증가 */
  floor?: string; addsFootprint?: boolean; addsStorey?: boolean;
}
/** 지수표 계산 입력: 건물 전체 (텍스트 항목) + 직접 고친 지수 */
export interface StdForm {
  structure: StructureKey | ""; usage: UsageKey | ""; landPrice: string; builtYear: string; adjustment: string;
  /** 불러온 공시지가의 기준연도 (직접 고치면 비움) */
  landPriceYear?: string;
  /** 고른 별표 8 가감 항목 (adjustment가 비어 있으면 이 항목들로 가감산율 계산) */
  adjKeys: AdjustKey[];
  ov: { structure: string; usage: string; location: string; residual: string };
}
export const emptyStd = (): StdForm => ({ structure: "", usage: "", landPrice: "", builtYear: "", adjustment: "", adjKeys: [], ov: { structure: "", usage: "", location: "", residual: "" } });
/** 건축사 현장조사 단계 (단계마다 「확인」 시각을 남김) */
export const SURVEY_STEPS = [
  { key: "building", title: "건축물" },
  { key: "violations", title: "위반 부분" },
  { key: "std", title: "시가표준액" },
  { key: "land", title: "대지·이력" },
  { key: "preview", title: "미리보기·출력" },
] as const;
export type SurveyStepKey = (typeof SURVEY_STEPS)[number]["key"];
export interface Unit { unit: string; legal: string }
export interface ZoneRow { zone: ExclusionZone; note: string; exceptionApplies: boolean }
const ZONES = ["planning_facility_site", "greenbelt", "military_protection", "road_side_zone", "urban_development_zone", "redevelopment_zone", "protected_forest", "disaster_or_env_zone"] as const;

export interface FormState {
  v: 1;
  buildingType: BuildingType | "";
  completed: YNU;
  legalTotal: string; legalResi: string;
  units: Unit[]; violations: Violation[]; zones: ZoneRow[];
  nfHousing: boolean; nfSince: YNU; detachedMax: string; road: string; landRight: LandRight;
  unpaid: YNU; unpaidAmount: string; priorCount: string; priorPaid: string; unitIncrease: boolean; asOfDate: string;
  /** computed: 지수표(구조·용도·위치·연도) / official: 확인한 값 / estimated: 예전 저장본(지수 숫자만) */
  stdMode: "computed" | "estimated" | "official"; official: string; officialYear: string;
  idx: { structure: string; usage: string; location: string; residual: string };
  std: StdForm;
  /** 현장조사 단계별 건축사 확인 시각 (ISO) */
  confirmed: Partial<Record<SurveyStepKey, string>>;
  ordinanceRate: string; smallReduction: string; aggravation: string; requiredSlots: string; costPerSlot: string;
}

let seq = 0;
export const newViolation = (residential = true): Violation => ({
  id: `v${++seq}`, label: "", kind: "unpermitted", area: "", residential, createsFloorArea: true, previouslyPenalized: false, unit: "",
  structure: "", builtYear: "", ov: { structure: "", residual: "" }, usage: "",
});

/** 예비 양성화 내역 → 현장조사 위반 항목 (현장조사를 처음 열 때 채움) */
export function planToViolations(items: PlanItem[]): Violation[] {
  return items.filter((x) => x.area > 0 || x.label).map((x) => ({
    ...newViolation(), label: (x.label || x.floor).slice(0, 100), kind: x.kind, area: x.area > 0 ? String(x.area) : "",
    createsFloorArea: x.createsFloorArea, structure: x.structure, usage: x.usage,
    ...(x.floor ? { floor: x.floor } : {}), ...(x.addsFootprint ? { addsFootprint: true } : {}), ...(x.addsStorey ? { addsStorey: true } : {}),
  }));
}

/** 현장조사 위반 항목 → 변경 후 개요 계산용 */
export function violationsToPlan(vs: Violation[]): PlanItem[] {
  return vs.map((v) => ({
    floor: v.floor ?? "", label: v.label, kind: v.kind, area: Math.max(0, Number(v.area.replace(/,/g, "")) || 0),
    structure: v.structure, usage: v.usage, createsFloorArea: v.createsFloorArea, addsFootprint: !!v.addsFootprint, addsStorey: !!v.addsStorey,
  }));
}
const STRUCT_KEYS = Object.keys(STRUCTURES) as StructureKey[];
const USAGE_KEYS = Object.keys(USAGES) as UsageKey[];
const STEP_KEYS = SURVEY_STEPS.map((x) => x.key);

const str = (x: unknown) => (typeof x === "string" ? x : typeof x === "number" && Number.isFinite(x) ? String(x) : "");
const bool = (x: unknown) => x === true;
const oneOf = <T extends string>(x: unknown, opts: readonly T[], d: T): T => (opts.includes(x as T) ? (x as T) : d);
const KINDS = ["unpermitted", "bcr_excess", "far_excess", "unreported", "other"] as const;
const YNUS = ["yes", "no", "unknown"] as const;

/** Accept a saved form defensively (it round-trips through the database as JSON). */
export function parseForm(raw: unknown): FormState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;
  const idx = (r.idx ?? {}) as Record<string, unknown>;
  return {
    v: 1,
    buildingType: oneOf(r.buildingType, ["multi_unit", "multi_household", "detached", ""] as const, ""),
    completed: oneOf(r.completed, YNUS, "unknown"),
    legalTotal: str(r.legalTotal), legalResi: str(r.legalResi),
    units: Array.isArray(r.units) ? r.units.slice(0, 200).map((u) => ({ unit: str((u as Unit).unit).slice(0, 20), legal: str((u as Unit).legal) })) : [],
    violations: Array.isArray(r.violations) && r.violations.length
      ? r.violations.slice(0, 50).map((x) => {
          const v = x as Partial<Violation>;
          const vo = (v.ov ?? {}) as Record<string, unknown>;
          return { ...newViolation(), label: str(v.label).slice(0, 100), kind: oneOf(v.kind, KINDS, "unpermitted"), area: str(v.area),
                   residential: v.residential !== false, createsFloorArea: v.createsFloorArea !== false, previouslyPenalized: bool(v.previouslyPenalized), unit: str(v.unit),
                   structure: oneOf(v.structure, [...STRUCT_KEYS, ""] as const, ""), builtYear: str(v.builtYear), ov: { structure: str(vo.structure), residual: str(vo.residual) },
                   usage: oneOf(v.usage, [...USAGE_KEYS, ""] as const, ""),
                   ...(str(v.floor) ? { floor: str(v.floor).slice(0, 20) } : {}),
                   ...(bool(v.addsFootprint) ? { addsFootprint: true } : {}), ...(bool(v.addsStorey) ? { addsStorey: true } : {}) };
        })
      : [newViolation()],
    zones: Array.isArray(r.zones) ? r.zones.slice(0, 20).filter((z) => ZONES.includes((z as ZoneRow).zone)).map((z) => ({ zone: (z as ZoneRow).zone, note: str((z as ZoneRow).note), exceptionApplies: bool((z as ZoneRow).exceptionApplies) })) : [],
    nfHousing: bool(r.nfHousing), nfSince: oneOf(r.nfSince, YNUS, "unknown"), detachedMax: str(r.detachedMax), road: str(r.road),
    landRight: oneOf(r.landRight, ["owned", "consent", "public_land_ok", "none", "unknown"] as const, "owned"),
    unpaid: oneOf(r.unpaid, YNUS, "no"), unpaidAmount: str(r.unpaidAmount), priorCount: str(r.priorCount) || "0", priorPaid: str(r.priorPaid) || "0",
    unitIncrease: bool(r.unitIncrease), asOfDate: str(r.asOfDate),
    // 예전 저장본에 std가 없으면 지수 숫자만 있는 방식(estimated) 그대로 엶
    stdMode: oneOf(r.stdMode, ["computed", "estimated", "official"] as const, r.std ? "computed" : "estimated"), official: str(r.official), officialYear: str(r.officialYear),
    idx: { structure: str(idx.structure) || "1", usage: str(idx.usage) || "1", location: str(idx.location) || "1", residual: str(idx.residual) || "0.8" },
    std: parseStd(r.std),
    confirmed: Object.fromEntries(Object.entries((r.confirmed ?? {}) as Record<string, unknown>).filter(([k, t]) => STEP_KEYS.includes(k as SurveyStepKey) && typeof t === "string" && !Number.isNaN(Date.parse(t))).map(([k, t]) => [k, t as string])),
    ordinanceRate: str(r.ordinanceRate), smallReduction: str(r.smallReduction), aggravation: str(r.aggravation),
    requiredSlots: str(r.requiredSlots), costPerSlot: str(r.costPerSlot),
  };
}

function parseStd(raw: unknown): StdForm {
  const d = (raw ?? {}) as Record<string, unknown>;
  const o = (d.ov ?? {}) as Record<string, unknown>;
  return {
    structure: oneOf(d.structure, [...STRUCT_KEYS, ""] as const, ""), usage: oneOf(d.usage, [...USAGE_KEYS, ""] as const, ""),
    landPrice: str(d.landPrice), ...(d.landPriceYear != null && d.landPriceYear !== "" ? { landPriceYear: str(d.landPriceYear) } : {}), builtYear: str(d.builtYear), adjustment: str(d.adjustment),
    adjKeys: Array.isArray(d.adjKeys) ? (d.adjKeys as unknown[]).filter((k): k is AdjustKey => ADJUST_KEYS.includes(k as AdjustKey)) : [],
    ov: { structure: str(o.structure), usage: str(o.usage), location: str(o.location), residual: str(o.residual) },
  };
}

type EligIn = {
  buildingType?: BuildingType; completedByCutoff?: YNU; totalFloorArea?: number; residentialFloorArea?: number;
  unitExclusiveAreas?: { unit: string; area: number }[]; localDetachedMax?: number | null; neighborhoodFacilityUsedAsHousing?: boolean;
  usedAsHousingSinceCutoff?: YNU; zones?: { zone: ExclusionZone; exceptionApplies?: boolean }[]; roadWidthM?: number | null; landRight?: LandRight; hasUnpaidPenalties?: boolean;
};
type EstIn = {
  asOfDate?: string | null;
  stdValue?: { mode: "official"; perSqm: number; valueYear?: number } | { mode: "estimated"; structureIndex: number; usageIndex: number; locationIndex: number; residualRate: number }
    | { mode: "computed"; structure: StructureKey; usage: UsageKey; landPricePerSqm?: number | null; landPriceYear?: number | null; builtYear?: number | null; adjustment?: number; adjustKeys?: AdjustKey[]; overrides?: { structure?: number; usage?: number; location?: number; residual?: number } };
  items?: { label: string; kind: Kind; areaSqm: number; previouslyPenalized: boolean; createsFloorArea: boolean; ordinanceRate?: number; structure?: StructureKey; builtYear?: number | null; usage?: UsageKey; overrides?: { structure?: number; residual?: number } }[];
  penalty?: { smallResidentialReduction?: number; aggravation?: number };
  fine?: { priorPenaltyCount: number; priorPenaltyPaid: number };
  parking?: { unitIncreasingMajorRepair: boolean; requiredSlots?: number; costPerSlot?: number | null };
  unpaidPenalties?: number;
};

/**
 * Rebuild a form from saved engine inputs when no raw form was kept (older records).
 * Approximate on two points the engine inputs don't carry: which violations are residential
 * (assumed all) and which unit each violation belongs to (left blank).
 */
export function formFromInputs(e: EligIn | null | undefined, s: EstIn | null | undefined): FormState {
  const items = s?.items ?? [];
  const added = items.reduce((a, x) => a + (x.areaSqm || 0), 0);
  const r2 = (x: number) => String(Math.max(0, Math.round(x * 100) / 100));
  const std = s?.stdValue;
  return {
    v: 1,
    buildingType: e?.buildingType ?? "",
    completed: e?.completedByCutoff ?? "unknown",
    legalTotal: e?.totalFloorArea != null ? r2(e.totalFloorArea - added) : "",
    legalResi: e?.residentialFloorArea != null ? r2(e.residentialFloorArea - added) : "",
    units: (e?.unitExclusiveAreas ?? []).map((u) => ({ unit: u.unit, legal: String(u.area) })),
    violations: items.length
      ? items.map((x) => ({ ...newViolation(), label: x.label, kind: x.kind, area: String(x.areaSqm), createsFloorArea: x.createsFloorArea, previouslyPenalized: x.previouslyPenalized,
          structure: x.structure ?? "", builtYear: x.builtYear != null ? String(x.builtYear) : "", ov: { structure: x.overrides?.structure != null ? String(x.overrides.structure) : "", residual: x.overrides?.residual != null ? String(x.overrides.residual) : "" }, usage: x.usage ?? "" }))
      : [newViolation()],
    zones: (e?.zones ?? []).map((z) => ({ zone: z.zone, note: "", exceptionApplies: !!z.exceptionApplies })),
    nfHousing: !!e?.neighborhoodFacilityUsedAsHousing, nfSince: e?.usedAsHousingSinceCutoff ?? "unknown",
    detachedMax: e?.localDetachedMax ? String(e.localDetachedMax) : "", road: e?.roadWidthM != null ? String(e.roadWidthM) : "",
    landRight: e?.landRight ?? "owned",
    unpaid: e?.hasUnpaidPenalties ? "yes" : "no", unpaidAmount: s?.unpaidPenalties ? String(s.unpaidPenalties) : "",
    priorCount: String(s?.fine?.priorPenaltyCount ?? 0), priorPaid: String(s?.fine?.priorPenaltyPaid ?? 0),
    unitIncrease: !!s?.parking?.unitIncreasingMajorRepair, asOfDate: s?.asOfDate ?? "",
    // 소유자 자가진단의 대략 지수는 건축사 계산에 쓰지 않고 지수표 방식으로 시작
    stdMode: std?.mode === "official" ? "official" : "computed",
    official: std?.mode === "official" ? String(std.perSqm) : "", officialYear: std?.mode === "official" && std.valueYear ? String(std.valueYear) : "",
    idx: std?.mode === "estimated"
      ? { structure: String(std.structureIndex), usage: String(std.usageIndex), location: String(std.locationIndex), residual: String(std.residualRate) }
      : { structure: "1", usage: "1", location: "1", residual: "0.8" },
    std: std?.mode === "computed"
      ? { structure: std.structure, usage: std.usage, landPrice: std.landPricePerSqm != null ? String(std.landPricePerSqm) : "", landPriceYear: std.landPriceYear != null ? String(std.landPriceYear) : "", builtYear: std.builtYear != null ? String(std.builtYear) : "",
          adjKeys: std.adjustKeys ?? [],
          // 가감 항목으로 정해진 값이면 숫자 칸은 비워 둠 (항목을 바꾸면 다시 계산되도록)
          adjustment: std.adjustment != null && std.adjustment !== 1 && !std.adjustKeys?.length ? String(std.adjustment) : "",
          ov: { structure: std.overrides?.structure != null ? String(std.overrides.structure) : "", usage: std.overrides?.usage != null ? String(std.overrides.usage) : "",
                location: std.overrides?.location != null ? String(std.overrides.location) : "", residual: std.overrides?.residual != null ? String(std.overrides.residual) : "" } }
      : emptyStd(),
    confirmed: {},
    ordinanceRate: items.find((x) => x.ordinanceRate != null)?.ordinanceRate?.toString() ?? "",
    smallReduction: s?.penalty?.smallResidentialReduction != null ? String(Math.round(s.penalty.smallResidentialReduction * 100)) : "",
    aggravation: s?.penalty?.aggravation != null ? String(Math.round(s.penalty.aggravation * 100)) : "",
    requiredSlots: s?.parking?.requiredSlots != null ? String(s.parking.requiredSlots) : "",
    costPerSlot: s?.parking?.costPerSlot != null ? String(s.parking.costPerSlot) : "",
  };
}
