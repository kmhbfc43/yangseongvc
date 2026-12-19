import { describe, expect, it } from "vitest";
import { checkEligibility, estimateCase } from "@/domain";
import { formFromInputs, parseForm, type FormState } from "@/app/_components/selfCheckForm";
import { SelfCheckSchema, SubmitCaseSchema, SurveySchema } from "@/server/schemas";

const form: FormState = {
  v: 1, buildingType: "multi_unit", completed: "yes", legalTotal: "180", legalResi: "180",
  units: [{ unit: "201호", legal: "58" }, { unit: "202호", legal: "60" }],
  violations: [
    { id: "v1", label: "베란다 확장", kind: "unpermitted", area: "12.5", residential: true, createsFloorArea: true, previouslyPenalized: false, unit: "201호", structure: "", builtYear: "", ov: { structure: "", residual: "" }, usage: "" },
    { id: "v2", label: "옥상 창고", kind: "unreported", area: "6", residential: false, createsFloorArea: true, previouslyPenalized: true, unit: "", structure: "panel", builtYear: "2019", ov: { structure: "", residual: "0.5" }, usage: "" },
  ],
  zones: [{ zone: "greenbelt", note: "개발제한구역", exceptionApplies: true }],
  nfHousing: false, nfSince: "unknown", detachedMax: "", road: "4", landRight: "owned",
  unpaid: "no", unpaidAmount: "", priorCount: "2", priorPaid: "1200000", unitIncrease: false, asOfDate: "2027-03-02",
  stdMode: "official", official: "905000", officialYear: "2026",
  idx: { structure: "1", usage: "1", location: "1", residual: "0.8" },
  std: { structure: "rc", usage: "housing", landPrice: "5200000", builtYear: "2002", adjustment: "", adjKeys: [], ov: { structure: "", usage: "", location: "1.3", residual: "" } },
  confirmed: { building: "2026-12-17T09:00:00.000Z" },
  ordinanceRate: "", smallReduction: "50", aggravation: "", requiredSlots: "", costPerSlot: "",
};

describe("saved calculator form", () => {
  it("survives a JSON round trip unchanged (ids are regenerated)", () => {
    const back = parseForm(JSON.parse(JSON.stringify(form)))!;
    expect(back).not.toBeNull();
    const strip = (f: FormState) => ({ ...f, violations: f.violations.map(({ id: _id, ...v }) => v) });
    expect(strip(back)).toEqual(strip(form));
  });

  it("rejects unknown versions and drops invalid values instead of trusting them", () => {
    expect(parseForm({ ...form, v: 2 })).toBeNull();
    expect(parseForm("nope")).toBeNull();
    const bad = parseForm({ ...form, buildingType: "apartment", zones: [{ zone: "moon", note: "", exceptionApplies: true }], violations: [{ kind: "x", area: 3 }] })!;
    expect(bad.buildingType).toBe("");
    expect(bad.zones).toEqual([]);
    expect(bad.violations[0]).toMatchObject({ kind: "unpermitted", area: "3", residential: true });
  });

  it("rebuilds legal areas from engine inputs by subtracting the violations", () => {
    const f = formFromInputs(
      { buildingType: "detached", completedByCutoff: "yes", totalFloorArea: 120, residentialFloorArea: 110, roadWidthM: 4, landRight: "consent" },
      { asOfDate: "2027-01-05", stdValue: { mode: "estimated", structureIndex: 1.1, usageIndex: 1, locationIndex: 0.9, residualRate: 0.7 },
        items: [{ label: "옥탑", kind: "unpermitted", areaSqm: 20, previouslyPenalized: false, createsFloorArea: true }],
        penalty: { smallResidentialReduction: 0.3 }, fine: { priorPenaltyCount: 1, priorPenaltyPaid: 500000 }, parking: { unitIncreasingMajorRepair: true } },
    );
    expect(f.legalTotal).toBe("100");
    expect(f.legalResi).toBe("90");
    expect(f.violations).toHaveLength(1);
    expect(f.violations[0]).toMatchObject({ label: "옥탑", area: "20" });
    expect(f.idx).toEqual({ structure: "1.1", usage: "1", location: "0.9", residual: "0.7" });
    expect(f.smallReduction).toBe("30");
    expect(f).toMatchObject({ priorCount: "1", priorPaid: "500000", unitIncrease: true, landRight: "consent", road: "4", asOfDate: "2027-01-05" });
  });
});

describe("payload limits", () => {
  const eligibility = { buildingType: "detached" as const, completedByCutoff: "yes" as const, totalFloorArea: 120, residentialFloorArea: 120 };
  it("accepts the form with a self-check and a survey", () => {
    expect(SelfCheckSchema.parse({ eligibility, form }).form).toBeDefined();
    expect(SurveySchema.parse({ eligibility, building: { form } }).building).toBeDefined();
    expect(checkEligibility(eligibility).verdict).toBeDefined();
  });
  it("rejects an oversized form", () => {
    const huge = { ...form, legalTotal: "x".repeat(70_000) };
    expect(() => SelfCheckSchema.parse({ eligibility, form: huge })).toThrow();
    expect(() => SurveySchema.parse({ eligibility, building: { form: huge, pad: "y".repeat(40_000) } })).toThrow();
  });
  it("a citizen submission may carry a self-check but no computed money", () => {
    const sub = SubmitCaseSchema.parse({
      address: "서울특별시 마포구 예시로 12", ownerName: "테스트", ownerPhone: "010-0000-0000", consentPrivacy: true, consentThirdParty: true,
      selfCheck: { eligibility, form, total: 1 },
    });
    expect(sub.selfCheck).not.toHaveProperty("total");
    expect(estimateCase).toBeTypeOf("function");
  });
});

import { planToViolations, violationsToPlan } from "@/app/_components/selfCheckForm";

describe("예비 양성화 내역 ↔ 현장조사 위반 항목", () => {
  const plan = [
    { floor: "옥탑", label: "옥탑방", kind: "unpermitted" as const, area: 24.5, structure: "panel" as const, usage: "" as const, createsFloorArea: true, addsFootprint: false, addsStorey: true },
    { floor: "", label: "", kind: "other" as const, area: 0, structure: "" as const, usage: "" as const, createsFloorArea: false, addsFootprint: false, addsStorey: false },
  ];
  it("현장조사를 처음 열 때 위반 항목으로 (빈 줄은 뺌), 실측 뒤 같은 모양으로 되돌림", () => {
    const vs = planToViolations(plan);
    expect(vs).toHaveLength(1);
    expect(vs[0]).toMatchObject({ label: "옥탑방", area: "24.5", structure: "panel", floor: "옥탑", addsStorey: true });
    expect(vs[0]!.addsFootprint).toBeUndefined();
    expect(violationsToPlan([{ ...vs[0]!, area: "26.1", structure: "light_steel" }])[0]).toEqual({ ...plan[0], area: 26.1, structure: "light_steel" });
  });
  it("위치·건축면적·층수 표시는 저장했다 다시 열어도 남음", () => {
    const f = parseForm({ v: 1, violations: planToViolations(plan) })!;
    expect(f.violations[0]).toMatchObject({ floor: "옥탑", addsStorey: true });
  });
});
