import { describe, expect, it } from "vitest";
import { adjustmentRate, basePriceFor, classifyPurpose, detachedAdjustFor, estimateCase, stdValuePerSqm, usageFromRegister, USAGES } from "@/domain";

describe("별표 5 용도지수 (행안부 훈령 제417호)", () => {
  it("주거용 행 값", () => {
    expect(USAGES.apartment.index).toBe(1.0); // Ⅰ-1
    expect(USAGES.housing.index).toBe(0.91); // Ⅰ-2·3·4·6
    expect(USAGES.farm_house.index).toBe(0.87); // Ⅰ-5 전업농어가주택·광산주택
    expect(USAGES.commercial.index).toBe(1.12); // Ⅱ-3 등
  });
  it("공업용·농수산용 행 값", () => {
    expect(USAGES.warehouse.index).toBe(0.8); // Ⅲ-7
    expect(USAGES.workshop.index).toBe(0.95); // Ⅲ-4
    expect(USAGES.farm_storage.index).toBe(0.49); // Ⅳ-6
    expect(USAGES.cold_storage.index).toBe(0.74); // Ⅳ-7
    expect(USAGES.livestock.index).toBe(0.37); // Ⅳ-2
    expect(USAGES.crop.index).toBe(0.37); // Ⅳ-5
    expect(USAGES.rural_shelter.index).toBe(0.85); // Ⅳ-8
  });
  it("건축물대장 용도 → 용도지수 행", () => {
    expect(usageFromRegister("단독주택", "농가주택")).toBe("farm_house");
    expect(usageFromRegister("단독주택(농어가주택)")).toBe("farm_house");
    expect(usageFromRegister("다가구주택")).toBe("housing");
    expect(usageFromRegister("아파트")).toBe("apartment");
    expect(usageFromRegister("제2종근린생활시설")).toBe("commercial");
    expect(usageFromRegister("제2종근린생활시설", "제조업소")).toBe("workshop");
    expect(usageFromRegister("동물및식물관련시설", "축사")).toBe("livestock");
    expect(usageFromRegister("창고시설", "창고")).toBe("warehouse");
    expect(usageFromRegister("창고시설", "농업용창고")).toBe("farm_storage");
    expect(usageFromRegister(null)).toBeNull();
  });
  it("대장에 「농가주택」만 적힌 집도 단독주택으로", () => {
    expect(classifyPurpose("농가주택", null).type).toBe("detached");
    expect(classifyPurpose("주택", "다중주택").type).toBe("detached");
  });
});

describe("유형별 건물신축가격기준액 (2026)", () => {
  it("주거용·상업용 860,000 / 공업용 840,000 / 농수산용 640,000", () => {
    expect(basePriceFor("2026-12-18", "residential").base).toBe(860_000);
    expect(basePriceFor("2026-12-18", "commercial").base).toBe(860_000);
    expect(basePriceFor("2026-12-18", "industrial").base).toBe(840_000);
    expect(basePriceFor("2026-12-18", "agricultural").base).toBe(640_000);
    expect(basePriceFor("2026-05-31", "agricultural")).toMatchObject({ year: 2025, base: 630_000 }); // 5월까지는 전년도
  });
  it("농가주택: 860,000 × 1.0 × 0.87 = 748,000", () => {
    const r = stdValuePerSqm({ mode: "computed", structure: "rc", usage: "farm_house" }, "2026-12-18");
    expect(r.perSqm).toBe(748_000);
    expect(r.line.formula).toContain("전업농어가주택");
  });
  it("축사는 농수산용 기준액: 640,000 × 0.55(패널) × 0.37 = 130,000", () => {
    expect(stdValuePerSqm({ mode: "computed", structure: "panel", usage: "livestock" }, "2026-12-18").perSqm).toBe(130_000);
  });
});

describe("위반 부분마다 다른 용도", () => {
  it("주택 마당의 무허가 창고는 공업용 기준액·창고 지수로", () => {
    const r = estimateCase({
      asOfDate: "2026-12-18",
      stdValue: { mode: "computed", structure: "rc", usage: "housing" },
      items: [
        { id: "a", label: "옥탑방", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true },
        { id: "b", label: "창고", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true, structure: "panel", usage: "warehouse" },
      ],
      penalty: { isResidential: true, areaForSmallTest: null }, fine: { priorPenaltyCount: 0, priorPenaltyPaid: 0 }, tax: {}, parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
    });
    const per = Object.fromEntries(r.stdValue.items!.map((x) => [x.label, x.perSqm]));
    expect(per["창고"]).toBe(369_000); // 840,000 × 0.55 × 0.80 = 369,600 → 천원 미만 절사
  });
  it("건물의 단독주택 면적 감산은 창고 부분에 적용하지 않음", () => {
    const r = estimateCase({
      asOfDate: "2026-12-18",
      stdValue: { mode: "computed", structure: "rc", usage: "housing", adjustment: 0.95, adjustKeys: ["detached_le60"] },
      items: [
        { id: "a", label: "옥탑방", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true, builtYear: 2020 },
        { id: "b", label: "창고", kind: "unpermitted", areaSqm: 10, previouslyPenalized: false, createsFloorArea: true, usage: "warehouse" },
      ],
      penalty: { isResidential: true, areaForSmallTest: null }, fine: { priorPenaltyCount: 0, priorPenaltyPaid: 0 }, tax: {}, parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
    });
    const per = Object.fromEntries(r.stdValue.items!.map((x) => [x.label, x.perSqm]));
    expect(per["창고"]).toBe(672_000); // 840,000 × 0.80, 가감 없음
    expect(per["옥탑방"]).toBe(643_000); // 860,000 × 0.91 × 잔가율 0.865(6년) × 0.95 = 643,092 → 가감은 주택 부분에 그대로
  });
});

describe("별표 8 가감산율", () => {
  it("증감률 합산", () => {
    expect(adjustmentRate([])).toBe(1);
    expect(adjustmentRate(["detached_le60"])).toBe(0.95);
    expect(adjustmentRate(["detached_le85", "steel_light_wall"])).toBe(0.87);
  });
  it("단독주택 1구 연면적 감산 제안", () => {
    expect(detachedAdjustFor(55)).toBe("detached_le60");
    expect(detachedAdjustFor(60)).toBe("detached_le60");
    expect(detachedAdjustFor(72)).toBe("detached_le85");
    expect(detachedAdjustFor(86)).toBeNull();
  });
  it("가감 항목은 산정식에 이름으로 남는다", () => {
    const r = stdValuePerSqm({ mode: "computed", structure: "rc", usage: "housing", adjustment: 0.95, adjustKeys: ["detached_le60"] }, "2026-12-18");
    expect(r.perSqm).toBe(743_000); // 860,000 × 0.91 × 0.95 = 743,470
    expect(r.line.formula).toContain("60㎡ 이하");
  });
});
