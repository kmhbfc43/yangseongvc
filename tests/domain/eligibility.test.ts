import { describe, expect, it } from "vitest";
import { checkEligibility, canTransition, nextStages, type EligibilityInput } from "@/domain";

const base: EligibilityInput = {
  buildingType: "multi_unit",
  completedByCutoff: "yes",
  residentialFloorArea: 500,
  totalFloorArea: 560,
  unitExclusiveAreas: [{ unit: "402호", area: 45 }],
  roadWidthM: 6,
  landRight: "owned",
};

describe("적용 대상 판정 (제3조)", () => {
  it("요건 충족 다세대 → eligible", () => {
    expect(checkEligibility(base).verdict).toBe("eligible");
  });
  it("세대 전용 85㎡ 초과 → ineligible", () => {
    expect(checkEligibility({ ...base, unitExclusiveAreas: [{ unit: "501호", area: 86.2 }] }).verdict).toBe("ineligible");
  });
  it("주거 비율 50% 미만 → ineligible", () => {
    expect(checkEligibility({ ...base, residentialFloorArea: 100, totalFloorArea: 250 }).verdict).toBe("ineligible");
  });
  it("완공 시점 미확인 → needs_review", () => {
    expect(checkEligibility({ ...base, completedByCutoff: "unknown" }).verdict).toBe("needs_review");
  });
  it("단독 200㎡: 조례 미확인이면 needs_review, 조례 330이면 eligible, 조례 없음(165)이면 확인 필요", () => {
    const d = { ...base, buildingType: "detached" as const, totalFloorArea: 200, residentialFloorArea: 200, unitExclusiveAreas: [] };
    expect(checkEligibility(d).verdict).toBe("needs_review");
    expect(checkEligibility({ ...d, localDetachedMax: 330 }).verdict).toBe("eligible");
    expect(checkEligibility({ ...d, localDetachedMax: 165 }).verdict).toBe("ineligible");
  });
  it("단독 400㎡ → 조례 상한 330 초과로 ineligible", () => {
    expect(checkEligibility({ ...base, buildingType: "detached", totalFloorArea: 400, residentialFloorArea: 400, localDetachedMax: 500 }).verdict).toBe("ineligible");
  });
  it("다가구 660㎡ 초과 → ineligible", () => {
    expect(checkEligibility({ ...base, buildingType: "multi_household", totalFloorArea: 700, residentialFloorArea: 700 }).verdict).toBe("ineligible");
  });
  it("근생주택: 2023 이전 사용 증빙 없으면 needs_review, 조건 안내", () => {
    const r = checkEligibility({ ...base, neighborhoodFacilityUsedAsHousing: true });
    expect(r.verdict).toBe("needs_review");
    expect(r.conditions.join()).toMatch(/주차장/);
  });
  it("개발제한구역: 예외 없으면 ineligible, 지정 전 건축 주장 시 needs_review", () => {
    expect(checkEligibility({ ...base, zones: [{ zone: "greenbelt" }] }).verdict).toBe("ineligible");
    expect(checkEligibility({ ...base, zones: [{ zone: "greenbelt", exceptionApplies: true }] }).verdict).toBe("needs_review");
  });
  it("접도구역은 예외 주장 불가", () => {
    expect(checkEligibility({ ...base, zones: [{ zone: "road_side_zone", exceptionApplies: true }] }).verdict).toBe("ineligible");
  });
  it("도로 3m 미만 → needs_review", () => {
    expect(checkEligibility({ ...base, roadWidthM: 2.5 }).verdict).toBe("needs_review");
  });
});

describe("진행 단계", () => {
  it("민원인은 신고 이후 철회 불가, 관리자는 정의된 전이 모두 가능", () => {
    expect(canTransition("submitted", "withdrawn", "citizen")).toBe(true);
    expect(canTransition("filed", "withdrawn", "citizen")).toBe(false);
    expect(canTransition("fine_issued", "approved", "admin")).toBe(true);
    expect(canTransition("submitted", "approved", "admin")).toBe(false);
  });
  it("건축사 다음 단계", () => {
    // 앞으로(과태료)·반려, 그리고 이전 단계(신고)로 되돌리기 (2026-12-17)
    expect(nextStages("under_review", "architect").sort()).toEqual(["filed", "fine_issued", "rejected"]);
    expect(nextStages("contracted", "architect")).toEqual(["surveying"]); // 계약은 되돌리지 않음
    expect(nextStages("surveying", "citizen")).toEqual([]);
  });
});
