/**
 * 1분 자가진단 답 → 정밀진단 첫 값.
 * 넓이는 구간의 가운데 값으로 넣고, 정밀진단 화면에서 정확한 값으로 고치게 합니다.
 */
import { AREA_RANGE, BUILT_RANGE, partStructureKey, type EasyAnswers, type EasyViolation } from "./easyCheck";
import type { StructureKey } from "./stdValueTables";

export const EASY_HANDOFF_KEY = "diagnosis-from-easy";

export type DiagVType = Exclude<EasyViolation, "unknown">;
export interface EasyHandoff {
  a: EasyAnswers;
  place: { parcel: Record<string, string | null>; roadAddr: string; jibunAddr: string } | null;
}
export interface DiagnosisSeed {
  building: "villa" | "detached" | "farm_house" | "multi_household" | "ngs_building" | null;
  /** area가 null이면 정밀진단의 기본값을 씀 */
  /** year = 늘린 부분을 지은 해 (1분 자가진단에서 고른 구간의 가장 늦은 해, 안 골랐으면 null → 정밀진단 기본값) */
  items: { type: DiagVType; area: number | null; structure: StructureKey | null; year: number | null }[];
  completed: "yes" | "no" | "unknown";
  priorCount: number;
  place: EasyHandoff["place"];
}

const ADDS_FLOOR = (t: DiagVType) => t === "rooftop" || t === "balcony" || t === "piloti" || t === "whole_building";
const PAID_COUNT: Record<EasyAnswers["paid"], number> = { never: 0, "1": 1, "2": 2, "3": 3, "4": 4, "5plus": 5, unknown: 0 };

export function easyToDiagnosis({ a, place }: EasyHandoff): DiagnosisSeed {
  const types = a.violations.filter((v): v is DiagVType => v !== "unknown");
  let mid: number | null = null;
  if (a.area !== "unknown") { const [lo, hi] = AREA_RANGE[a.area]; mid = Math.round((lo + hi) / 2); }
  // 1분 자가진단의 넓이는 위반 전체 합계: 넓이가 늘어나는 항목에 나눠 넣고, 그런 항목이 없으면 전부에 나눔
  const takers = types.some(ADDS_FLOOR) ? types.filter(ADDS_FLOOR) : types;
  const share = mid != null && takers.length ? Math.max(1, Math.round((mid / takers.length) * 10) / 10) : null;
  return {
    building: a.building === "unknown" ? null : a.building,
    // 1분 자가진단에서 고른 '늘린 부분 구조'는 넓이가 늘어나는 항목에만
    items: types.map((type) => ({ type, area: takers.includes(type) ? share : null, structure: ADDS_FLOOR(type) ? partStructureKey(a.partStructure) : null,
      year: ADDS_FLOOR(type) && a.partBuilt && a.partBuilt !== "unknown" ? BUILT_RANGE[a.partBuilt][1] : null })),
    completed: a.completed,
    priorCount: PAID_COUNT[a.paid],
    place,
  };
}
