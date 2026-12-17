import { describe, expect, it } from "vitest";
import { estimateCase, locationIndex, residualRate, structureFromRegister } from "@/domain";

describe("시가표준액 지수표 (행안부 훈령 제417호 별표 4~7)", () => {
  it("위치지수: ㎡당 개별공시지가 구간 (이하/초과)", () => {
    expect(locationIndex(5_800_000).index).toBe(1.24);
    expect(locationIndex(1_000_000).index).toBe(1.0); // 1,000천원 이하
    expect(locationIndex(1_000_001).index).toBe(1.03);
    expect(locationIndex(8_000).index).toBe(0.8);
    expect(locationIndex(90_000_000).index).toBe(1.69);
  });
  it("잔가율: 1 − 상각률 × 경과연수, 최종 10%", () => {
    expect(residualRate("rc", 10)).toBeCloseTo(0.775, 4);
    expect(residualRate("rc", 45)).toBe(0.1);
    expect(residualRate("panel", 3)).toBeCloseTo(0.73, 4);
    expect(residualRate("src", 0)).toBe(1);
  });
  it("건축물대장 구조 이름 → 지수표 구조", () => {
    expect(structureFromRegister("철근콘크리트구조")).toBe("rc");
    expect(structureFromRegister("철골철근콘크리트구조")).toBe("src");
    expect(structureFromRegister("경량철골구조")).toBe("light_steel");
    expect(structureFromRegister("일반철골구조")).toBe("steel");
    expect(structureFromRegister("벽돌구조")).toBe("brick");
    expect(structureFromRegister("시멘트벽돌조")).toBe("cement_brick");
    expect(structureFromRegister("조립식판넬조")).toBe("panel");
    expect(structureFromRegister("블록구조")).toBe("block");
    expect(structureFromRegister("기타구조")).toBeNull();
  });
});

describe("지수표로 계산한 과태료 (위반 항목별 구조·지은 해)", () => {
  const base = {
    asOfDate: "2026-12-17",
    stdValue: { mode: "computed" as const, structure: "rc" as const, usage: "housing" as const, landPricePerSqm: 5_800_000, builtYear: 2010 },
    penalty: { isResidential: true, areaForSmallTest: 300 },
    fine: { priorPenaltyCount: 0, priorPenaltyPaid: 0 },
    tax: {},
    parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
  };
  it("건물: 860,000 × 1.00 × 0.91 × 1.24 × 0.64 → 천원 미만 절사 621,000원", () => {
    const r = estimateCase({ ...base, items: [{ id: "a", label: "증축", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true }] });
    expect(r.stdValue.perSqm).toBe(621_000);
    expect(r.penaltyPerRound.total).toBe(621_000 * 0.5 * 10);
  });
  it("판넬 옥탑(2019년)은 자기 구조·연수로: 860,000 × 0.55 × 0.91 × 1.24 × 0.37 → 197,000원", () => {
    const r = estimateCase({ ...base, items: [
      { id: "a", label: "옥탑", kind: "unpermitted", areaSqm: 20, previouslyPenalized: false, createsFloorArea: true, structure: "panel", builtYear: 2019 },
      { id: "b", label: "베란다", kind: "unreported", areaSqm: 5, previouslyPenalized: false, createsFloorArea: true },
    ] });
    expect(r.stdValue.items[0]!.perSqm).toBe(197_000);
    expect(r.penaltyPerRound.items[0]!.roundAmount).toBe(197_000 * 0.5 * 20);
    expect(r.penaltyPerRound.items[1]!.roundAmount).toBe(621_000 * 0.5 * 5 * 0.7);
    // 취득세 과세표준도 항목별 값의 합
    expect(r.tax.base).toBe(197_000 * 20 + 621_000 * 5);
  });
  it("공시지가·지은 해가 없으면 위치 1.00, 잔가율 100%로 계산하고 알림", () => {
    const r = estimateCase({ ...base, stdValue: { mode: "computed", structure: "rc", usage: "housing" }, items: [{ id: "a", label: "증축", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true }] });
    expect(r.stdValue.perSqm).toBe(782_000); // 860,000 × 0.91
    expect(r.warnings.join(" ")).toMatch(/위치지수 1\.00/);
  });
});
