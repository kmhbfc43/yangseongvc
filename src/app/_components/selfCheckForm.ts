/**
 * The calculator's raw form, saved with a case so a 건축사 (or the citizen's own self-check)
 * can be reopened exactly as it was entered. Computed money figures are never part of it —
 * the server always recomputes from the eligibility/estimate inputs.
 */
import type { BuildingType, ExclusionZone } from "@/domain/eligibility";

export type YNU = "yes" | "no" | "unknown";
export type Kind = "unpermitted" | "bcr_excess" | "far_excess" | "unreported" | "other";
export type LandRight = "owned" | "consent" | "public_land_ok" | "none" | "unknown";

export interface Violation { id: string; label: string; kind: Kind; area: string; residential: boolean; createsFloorArea: boolean; previouslyPenalized: boolean; unit: string }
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
  stdMode: "estimated" | "official"; official: string; officialYear: string;
  idx: { structure: string; usage: string; location: string; residual: string };
  ordinanceRate: string; smallReduction: string; aggravation: string; requiredSlots: string; costPerSlot: string;
}

let seq = 0;
export const newViolation = (residential = true): Violation => ({
  id: `v${++seq}`, label: "", kind: "unpermitted", area: "", residential, createsFloorArea: true, previouslyPenalized: false, unit: "",
});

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
          return { ...newViolation(), label: str(v.label).slice(0, 100), kind: oneOf(v.kind, KINDS, "unpermitted"), area: str(v.area),
                   residential: v.residential !== false, createsFloorArea: v.createsFloorArea !== false, previouslyPenalized: bool(v.previouslyPenalized), unit: str(v.unit) };
        })
      : [newViolation()],
    zones: Array.isArray(r.zones) ? r.zones.slice(0, 20).filter((z) => ZONES.includes((z as ZoneRow).zone)).map((z) => ({ zone: (z as ZoneRow).zone, note: str((z as ZoneRow).note), exceptionApplies: bool((z as ZoneRow).exceptionApplies) })) : [],
    nfHousing: bool(r.nfHousing), nfSince: oneOf(r.nfSince, YNUS, "unknown"), detachedMax: str(r.detachedMax), road: str(r.road),
    landRight: oneOf(r.landRight, ["owned", "consent", "public_land_ok", "none", "unknown"] as const, "owned"),
    unpaid: oneOf(r.unpaid, YNUS, "no"), unpaidAmount: str(r.unpaidAmount), priorCount: str(r.priorCount) || "0", priorPaid: str(r.priorPaid) || "0",
    unitIncrease: bool(r.unitIncrease), asOfDate: str(r.asOfDate),
    stdMode: oneOf(r.stdMode, ["estimated", "official"] as const, "estimated"), official: str(r.official), officialYear: str(r.officialYear),
    idx: { structure: str(idx.structure) || "1", usage: str(idx.usage) || "1", location: str(idx.location) || "1", residual: str(idx.residual) || "0.8" },
    ordinanceRate: str(r.ordinanceRate), smallReduction: str(r.smallReduction), aggravation: str(r.aggravation),
    requiredSlots: str(r.requiredSlots), costPerSlot: str(r.costPerSlot),
  };
}

type EligIn = {
  buildingType?: BuildingType; completedByCutoff?: YNU; totalFloorArea?: number; residentialFloorArea?: number;
  unitExclusiveAreas?: { unit: string; area: number }[]; localDetachedMax?: number | null; neighborhoodFacilityUsedAsHousing?: boolean;
  usedAsHousingSinceCutoff?: YNU; zones?: { zone: ExclusionZone; exceptionApplies?: boolean }[]; roadWidthM?: number | null; landRight?: LandRight; hasUnpaidPenalties?: boolean;
};
type EstIn = {
  asOfDate?: string | null;
  stdValue?: { mode: "official"; perSqm: number; valueYear?: number } | { mode: "estimated"; structureIndex: number; usageIndex: number; locationIndex: number; residualRate: number };
  items?: { label: string; kind: Kind; areaSqm: number; previouslyPenalized: boolean; createsFloorArea: boolean; ordinanceRate?: number }[];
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
      ? items.map((x) => ({ ...newViolation(), label: x.label, kind: x.kind, area: String(x.areaSqm), createsFloorArea: x.createsFloorArea, previouslyPenalized: x.previouslyPenalized }))
      : [newViolation()],
    zones: (e?.zones ?? []).map((z) => ({ zone: z.zone, note: "", exceptionApplies: !!z.exceptionApplies })),
    nfHousing: !!e?.neighborhoodFacilityUsedAsHousing, nfSince: e?.usedAsHousingSinceCutoff ?? "unknown",
    detachedMax: e?.localDetachedMax ? String(e.localDetachedMax) : "", road: e?.roadWidthM != null ? String(e.roadWidthM) : "",
    landRight: e?.landRight ?? "owned",
    unpaid: e?.hasUnpaidPenalties ? "yes" : "no", unpaidAmount: s?.unpaidPenalties ? String(s.unpaidPenalties) : "",
    priorCount: String(s?.fine?.priorPenaltyCount ?? 0), priorPaid: String(s?.fine?.priorPenaltyPaid ?? 0),
    unitIncrease: !!s?.parking?.unitIncreasingMajorRepair, asOfDate: s?.asOfDate ?? "",
    stdMode: std?.mode === "official" ? "official" : "estimated",
    official: std?.mode === "official" ? String(std.perSqm) : "", officialYear: std?.mode === "official" && std.valueYear ? String(std.valueYear) : "",
    idx: std?.mode === "estimated"
      ? { structure: String(std.structureIndex), usage: String(std.usageIndex), location: String(std.locationIndex), residual: String(std.residualRate) }
      : { structure: "1", usage: "1", location: "1", residual: "0.8" },
    ordinanceRate: items.find((x) => x.ordinanceRate != null)?.ordinanceRate?.toString() ?? "",
    smallReduction: s?.penalty?.smallResidentialReduction != null ? String(Math.round(s.penalty.smallResidentialReduction * 100)) : "",
    aggravation: s?.penalty?.aggravation != null ? String(Math.round(s.penalty.aggravation * 100)) : "",
    requiredSlots: s?.parking?.requiredSlots != null ? String(s.parking.requiredSlots) : "",
    costPerSlot: s?.parking?.costPerSlot != null ? String(s.parking.costPerSlot) : "",
  };
}
