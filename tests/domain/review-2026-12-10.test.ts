/**
 * 건축사 검토(2026.12.10 수기) 반영 사항 테스트
 *  - A5: 일부 세대만 85㎡ 초과 → 해당 세대만 제외, '검토 필요'
 *  - B6: 기준일에 따라 시가표준액 연도 선택 (매년 6월 전환)
 *  - 5-3: 과태료를 '산정액 − 기납부액 = 예상액'으로 표시
 */
import { describe, expect, it } from "vitest";
import {
  checkEligibility, estimateCase, penaltyPerRound, specialActFine, stdValuePerSqm, stdValueYearFor,
  type EligibilityInput, type ViolationItem,
} from "@/domain";

const base: EligibilityInput = {
  buildingType: "multi_unit",
  completedByCutoff: "yes",
  residentialFloorArea: 500,
  totalFloorArea: 560,
  roadWidthM: 6,
  landRight: "owned",
};

describe("A5 — 일부 세대만 85㎡ 초과", () => {
  it("해당 세대만 제외하고 검토 필요", () => {
    const r = checkEligibility({ ...base, unitExclusiveAreas: [{ unit: "401호", area: 70 }, { unit: "501호", area: 88.4 }] });
    expect(r.verdict).toBe("needs_review");
    expect(r.excludedUnits).toEqual(["501호"]);
    expect(r.findings.find((x) => x.code === "area_partial")?.message).toMatch(/501호/);
  });
  it("모든 세대가 초과하면 부적합", () => {
    const r = checkEligibility({ ...base, unitExclusiveAreas: [{ unit: "501호", area: 88.4 }] });
    expect(r.verdict).toBe("ineligible");
    expect(r.excludedUnits).toEqual(["501호"]);
  });
  it("초과 세대 없으면 제외 목록 비어 있음", () => {
    expect(checkEligibility({ ...base, unitExclusiveAreas: [{ unit: "401호", area: 45 }] }).excludedUnits).toEqual([]);
  });
});

describe("B6 — 시가표준액 적용 연도", () => {
  it("6월부터 그 해 값, 5월까지는 전년도 값", () => {
    expect(stdValueYearFor("2026-12-17")).toBe(2026);
    expect(stdValueYearFor("2027-05-31")).toBe(2026);
    expect(stdValueYearFor("2027-06-01")).toBe(2027);
    expect(stdValueYearFor("2026-03-01")).toBe(2025);
  });
  const est = { mode: "estimated" as const, structureIndex: 1, usageIndex: 1, locationIndex: 1, residualRate: 1 };
  it("추정 모드: 기준일의 연도 기준액 사용 (2026.3 → 2025년 840,000)", () => {
    expect(stdValuePerSqm(est, "2026-03-01").perSqm).toBe(840_000);
    expect(stdValuePerSqm(est, "2026-12-17").perSqm).toBe(860_000);
  });
  it("아직 고시 전 연도(2027.6 이후)는 최신값 + 경고", () => {
    const r = stdValuePerSqm(est, "2027-06-10");
    expect(r.perSqm).toBe(860_000);
    expect(r.warnings.join()).toMatch(/2027년 건물신축가격기준액이 아직/);
  });
  it("공식값의 연도가 기준일과 다르면 경고", () => {
    const r = stdValuePerSqm({ mode: "official", perSqm: 500_000, valueYear: 2026 }, "2027-07-01");
    expect(r.warnings.join()).toMatch(/2027년 값이 적용/);
    expect(stdValuePerSqm({ mode: "official", perSqm: 500_000, valueYear: 2026 }, "2027-05-01").warnings).toHaveLength(0);
  });
});

describe("5-3 — 산정액 − 기납부액 = 예상액", () => {
  const item = (o: Partial<ViolationItem> = {}): ViolationItem => ({
    id: "v1", label: "옥상 증축", kind: "unpermitted", areaSqm: 14.94,
    previouslyPenalized: true, createsFloorArea: true, ...o,
  });
  const round = penaltyPerRound(500_000, [item()], { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 });

  it("2회 부과·485만원 납부: 9,337,500 − 4,850,000 = 4,487,500", () => {
    const f = specialActFine(round, { priorPenaltyCount: 2, priorPenaltyPaid: 4_850_000 });
    expect(f.breakdown).toEqual({ assessed: 9_337_500, priorPaidDeducted: 4_850_000, expected: 4_487_500 });
    expect(f.total).toBe(f.breakdown.expected);
    expect(f.lines.at(-1)!.formula).toBe("산정액 9,337,500원 − 기납부액 4,850,000원 = 예상액 4,487,500원");
  });
  it("기납부액이 5회분보다 많으면 차감액은 5회분까지", () => {
    const f = specialActFine(round, { priorPenaltyCount: 4, priorPenaltyPaid: 99_000_000 });
    expect(f.breakdown).toEqual({ assessed: 9_337_500, priorPaidDeducted: 9_337_500, expected: 0 });
  });
  it("5회 이상 부과: 산정액 0", () => {
    expect(specialActFine(round, { priorPenaltyCount: 5, priorPenaltyPaid: 9_000_000 }).breakdown.expected).toBe(0);
  });
  it("통합 산출에도 breakdown과 기준일이 실림", () => {
    const e = estimateCase({
      asOfDate: "2026-12-17",
      stdValue: { mode: "official", perSqm: 500_000, valueYear: 2026 },
      items: [item()],
      penalty: { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 },
      fine: { priorPenaltyCount: 2, priorPenaltyPaid: 4_850_000 },
      tax: { ruralTaxExempt: true },
      parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
    });
    expect(e.asOfDate).toBe("2026-12-17");
    expect(e.fine.breakdown.expected).toBe(4_487_500);
    expect(e.total).toBe(4_708_610); // 백서 6장 계산 예시와 동일
    expect(e.warnings.some((w) => w.includes("연도"))).toBe(false);
  });
});
