import { RULES } from "./rules";

/** Building categories under 특정건축물법 제3조 제1항 */
export type BuildingType =
  | "multi_unit" // 다세대주택 (제1호)
  | "detached" // 단독주택, 다가구 제외 (제2호 가목)
  | "multi_household"; // 다가구주택 (제2호 나목)

/** 제3조 제2항 exclusion zones. `exceptionApplies` = the 호's own exception (e.g. built before designation). */
export type ExclusionZone =
  | "planning_facility_site" // 1. 도시·군계획시설 부지 (예외 없음)
  | "greenbelt" // 2. 개발제한구역 (지정 전 건축 예외)
  | "military_protection" // 3. 군사기지·시설 보호구역 (지정 전 건축 / 국방부 결정 예외)
  | "road_side_zone" // 4. 접도구역 (예외 없음)
  | "urban_development_zone" // 5. 도시개발구역 (사업 지장 없으면 예외)
  | "redevelopment_zone" // 6. 정비구역 (사업 지장 없으면 예외)
  | "protected_forest" // 7. 보전산지 (예외 없음)
  | "disaster_or_env_zone"; // 8. 대통령령 상습재해구역 등 (예외 없음)

const ZONE_LABEL: Record<ExclusionZone, { label: string; hasException: boolean }> = {
  planning_facility_site: { label: "도시·군계획시설 부지", hasException: false },
  greenbelt: { label: "개발제한구역", hasException: true },
  military_protection: { label: "군사기지 및 군사시설 보호구역", hasException: true },
  road_side_zone: { label: "접도구역", hasException: false },
  urban_development_zone: { label: "도시개발구역", hasException: true },
  redevelopment_zone: { label: "정비구역", hasException: true },
  protected_forest: { label: "보전산지", hasException: false },
  disaster_or_env_zone: { label: "상습재해구역 등(대통령령)", hasException: false },
};

export interface EligibilityInput {
  buildingType: BuildingType;
  /** 2023-12-31 당시 사실상 완공 — "yes" requires evidence (항공사진, 로드뷰, 전입·임대 기록 등) */
  completedByCutoff: "yes" | "no" | "unknown";
  /** 주거용 연면적 / 전체 연면적 */
  residentialFloorArea: number;
  totalFloorArea: number;
  /** 다세대: 세대별 주거전용면적 (미승인 증축·확장 발코니 포함 실측치) */
  unitExclusiveAreas?: { unit: string; area: number }[];
  /** 단독 상한 조례값 (165~330). null/undefined → 165 (부칙 제4조) */
  localDetachedMax?: number | null;
  /** 제3조 제1항 제3호: 근생 허가 후 사실상 주택 사용 */
  neighborhoodFacilityUsedAsHousing?: boolean;
  /** 위 경우 2023-12-31 이전부터 주택 사용했는지 */
  usedAsHousingSinceCutoff?: "yes" | "no" | "unknown";
  zones?: { zone: ExclusionZone; exceptionApplies?: boolean }[];
  /** 제3조 제3항: 종전 특조법으로 사용승인 받고 소유권 변동 없음 */
  approvedUnderPriorActWithoutOwnershipChange?: boolean;
  /** 제6조 제1항 제2호 */
  roadWidthM?: number | null;
  /** 제6조 제1항 제1호: 대지 소유 또는 사용 권원 */
  landRight?: "owned" | "consent" | "public_land_ok" | "none" | "unknown";
  /** 제6조 제1항 제4호: 체납 과태료·이행강제금 */
  hasUnpaidPenalties?: boolean;
}

export type Verdict = "eligible" | "ineligible" | "needs_review";

export interface Finding {
  code: string;
  verdict: Verdict;
  message: string;
  basis: string;
}

export interface EligibilityResult {
  verdict: Verdict;
  findings: Finding[];
  /** Requirements that will apply at approval (not eligibility blockers) */
  conditions: string[];
  /** 다세대: 전용 85㎡ 초과로 대상에서 빠지는 세대 */
  excludedUnits: string[];
}

export function checkEligibility(i: EligibilityInput): EligibilityResult {
  const f: Finding[] = [];
  const conditions: string[] = [];
  const excludedUnits: string[] = [];
  const add = (code: string, verdict: Verdict, message: string, basis: string) =>
    f.push({ code, verdict, message, basis });

  // 완공 시점
  if (i.completedByCutoff === "no")
    add("cutoff", "ineligible", "2023년 12월 31일 이후 완공된 부분은 대상이 아닙니다.", RULES.completionCutoff.source);
  else if (i.completedByCutoff === "unknown")
    add("cutoff", "needs_review", "2023.12.31 이전 완공 증빙(항공사진·로드뷰 촬영일 등)이 필요합니다.", RULES.completionCutoff.source);

  // 주거용 비율
  if (!(i.totalFloorArea > 0)) {
    add("ratio", "needs_review", "연면적이 입력되지 않았습니다.", RULES.residentialRatioMin.source);
  } else {
    const ratio = i.residentialFloorArea / i.totalFloorArea;
    if (ratio < RULES.residentialRatioMin.value)
      add("ratio", "ineligible", `주거용 비율 ${(ratio * 100).toFixed(1)}% — 50% 이상이어야 합니다.`, RULES.residentialRatioMin.source);
  }

  // 유형별 면적
  if (i.buildingType === "multi_unit") {
    const units = i.unitExclusiveAreas ?? [];
    if (units.length === 0) add("area", "needs_review", "세대별 전용면적(실측)을 입력해야 합니다.", RULES.multiUnitExclusiveAreaMax.source);
    const over = units.filter((u) => u.area > RULES.multiUnitExclusiveAreaMax.value);
    excludedUnits.push(...over.map((u) => u.unit));
    const list = over.map((u) => `${u.unit}(${u.area.toFixed(2)}㎡)`).join(", ");
    // 건축사 검토(2026.12.10, A5): 일부 세대만 초과하면 해당 세대만 제외하고 '검토 필요'로 표시
    if (over.length > 0 && over.length === units.length)
      add("area", "ineligible", `모든 세대가 전용 85㎡ 초과: ${list}`, RULES.multiUnitExclusiveAreaMax.source);
    else if (over.length > 0)
      add("area_partial", "needs_review", `전용 85㎡ 초과 세대는 제외: ${list} — 나머지 세대만 대상`, `${RULES.multiUnitExclusiveAreaMax.source}; ${RULES.partialUnitExclusion.source}`);
  } else if (i.buildingType === "detached") {
    const floor = RULES.detachedFloorAreaMax.value;
    const ceiling = RULES.detachedFloorAreaOrdinanceCeiling.value;
    if (i.localDetachedMax == null) {
      // 조례 상한을 아직 모름: 165 이하 OK, 330 초과 불가, 그 사이는 확인 필요
      if (i.totalFloorArea > ceiling)
        add("area", "ineligible", `연면적 ${i.totalFloorArea.toFixed(2)}㎡ — 조례 최대치 ${ceiling}㎡ 초과`, RULES.detachedFloorAreaOrdinanceCeiling.source);
      else if (i.totalFloorArea > floor)
        add("area", "needs_review", "165㎡ 초과 — 해당 지자체 조례 상한(최대 330㎡) 확인 필요", RULES.detachedFloorAreaOrdinanceCeiling.source);
    } else {
      const max = Math.min(Math.max(i.localDetachedMax, floor), ceiling);
      if (i.totalFloorArea > max)
        add("area", "ineligible", `연면적 ${i.totalFloorArea.toFixed(2)}㎡ — 상한 ${max}㎡ 초과`, RULES.detachedFloorAreaMax.source);
    }
  } else if (i.buildingType === "multi_household") {
    if (i.totalFloorArea > RULES.multiHouseholdFloorAreaMax.value)
      add("area", "ineligible", `연면적 ${i.totalFloorArea.toFixed(2)}㎡ — 660㎡ 초과`, RULES.multiHouseholdFloorAreaMax.source);
  }

  // 근생주택 (제3호)
  if (i.neighborhoodFacilityUsedAsHousing) {
    if (i.usedAsHousingSinceCutoff === "no")
      add("ngs", "ineligible", "근생 → 주택 사용은 2023.12.31 이전부터여야 합니다.", "특정건축물법 제3조 제1항 제3호");
    else if (i.usedAsHousingSinceCutoff !== "yes")
      add("ngs", "needs_review", "2023.12.31 이전부터 주택으로 사용한 증빙(전입·임대차·공과금 등)이 필요합니다.", "특정건축물법 제3조 제1항 제3호");
    conditions.push("근생주택: 건축법 제49조·제50조·제52조 및 소방시설법 제12조 준수 필요 (제6조 제1항 제3호)");
    conditions.push("근생주택: 부설주차장 설치 또는 설치비용 납부 대상 (제7조 제1항 단서)");
  }

  // 제외 구역
  for (const z of i.zones ?? []) {
    const meta = ZONE_LABEL[z.zone];
    if (meta.hasException && z.exceptionApplies)
      add(`zone_${z.zone}`, "needs_review", `${meta.label} — 예외 해당 주장: 근거자료 확인 필요`, "특정건축물법 제3조 제2항");
    else add(`zone_${z.zone}`, "ineligible", `${meta.label} 내 건축물은 적용 제외`, "특정건축물법 제3조 제2항");
  }

  if (i.approvedUnderPriorActWithoutOwnershipChange)
    add("prior_act", "ineligible", "종전 특조법으로 사용승인 후 소유권 변동이 없는 건축물은 제외", "특정건축물법 제3조 제3항");

  // 사용승인 기준 (제6조) — blockers for approval, flagged as review
  if (i.roadWidthM != null && i.roadWidthM < RULES.minRoadWidthM.value)
    add("road", "needs_review", `도로 너비 ${i.roadWidthM}m — 3m 미만 (화재안전 확인 시 일부 기준 배제 가능)`, RULES.minRoadWidthM.source);
  if (i.landRight === "none")
    add("land", "ineligible", "대지 소유 또는 사용 권원이 없습니다.", "특정건축물법 제6조 제1항 제1호");
  else if (i.landRight === "unknown" || i.landRight === undefined)
    add("land", "needs_review", "대지 권리 증명서류 확인 필요", "특정건축물법 제6조 제1항 제1호");
  if (i.hasUnpaidPenalties)
    conditions.push("체납 과태료·이행강제금 완납 필요 (1년 내 납부 조건부 승인 가능, 제6조 제1항 제4호)");

  const verdict: Verdict = f.some((x) => x.verdict === "ineligible")
    ? "ineligible"
    : f.some((x) => x.verdict === "needs_review")
      ? "needs_review"
      : "eligible";

  return { verdict, findings: f, conditions, excludedUnits };
}
