/** 계산기·현장조사서·서류에서 같이 쓰는 이름표 */
import type { BuildingType, ExclusionZone } from "@/domain/eligibility";
import type { Kind } from "./selfCheckForm";

export const TYPE_LABEL: Record<BuildingType, string> = {
  multi_unit: "다세대주택",
  multi_household: "다가구주택",
  detached: "단독주택",
};
export const KIND_LABEL: Record<Kind, string> = {
  unpermitted: "무허가 증축·신축 (100%)",
  bcr_excess: "건폐율 초과 (80%)",
  far_excess: "용적률 초과 (90%)",
  unreported: "무신고 증축·대수선 (70%)",
  other: "기타 위반 (용도변경 등)",
};
export const ZONE_LABEL: Record<ExclusionZone, string> = {
  planning_facility_site: "도시·군계획시설 부지",
  greenbelt: "개발제한구역",
  military_protection: "군사기지·군사시설 보호구역",
  road_side_zone: "접도구역",
  urban_development_zone: "도시개발구역",
  redevelopment_zone: "정비구역",
  protected_forest: "보전산지",
  disaster_or_env_zone: "상습재해구역 등",
};
export const ZONE_HAS_EXCEPTION: ExclusionZone[] = ["greenbelt", "military_protection", "urban_development_zone", "redevelopment_zone"];
export const VERDICT_TEXT = {
  eligible: { big: "신고 대상으로 보입니다", sub: "입력하신 내용 기준입니다. 건축사 현장조사로 확정됩니다." },
  ineligible: { big: "신고 대상이 아닌 것으로 보입니다", sub: "아래 사유를 확인하세요. 사실관계가 다르면 건축사와 상담하세요." },
  needs_review: { big: "건축사 확인이 필요합니다", sub: "자동으로 판단할 수 없는 항목이 있습니다. 아래 내용을 확인하세요." },
} as const;
