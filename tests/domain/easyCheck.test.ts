import { describe, expect, it } from "vitest";
import { easyCheck, type EasyAnswers } from "@/domain/easyCheck";
import { checkEligibility, estimateCase } from "@/domain";
import { EligibilitySchema, EstimateSchema } from "@/server/schemas";

const base: EasyAnswers = {
  violations: ["rooftop"], building: "detached", completed: "yes", size: "s165", residentialHalf: "unknown", area: "a20", paid: "never",
};
const AS_OF = "2027-01-15";

describe("1분 자가진단 판단", () => {
  it("2023년 이전 완공 165㎡ 이하 단독, 옥탑 증축 → 가능성 높음", () => {
    const r = easyCheck(base, AS_OF);
    expect(r.verdict).toBe("likely");
    expect(r.reasons.every((x) => x.tone === "ok")).toBe(true);
  });
  it("2024년 이후 완공 → 어려움", () => {
    expect(easyCheck({ ...base, completed: "no" }, AS_OF).verdict).toBe("unlikely");
  });
  it("완공 시기 모름·면적 모름·종류 모름 → 확인 필요", () => {
    expect(easyCheck({ ...base, completed: "unknown" }, AS_OF).verdict).toBe("check");
    expect(easyCheck({ ...base, size: "unknown" }, AS_OF).verdict).toBe("check");
    expect(easyCheck({ ...base, building: "unknown", size: "unknown" }, AS_OF).verdict).toBe("check");
    expect(easyCheck({ ...base, violations: ["unknown"] }, AS_OF).verdict).toBe("check");
  });
  it("면적 기준은 엔진과 같음: 단독 165~330 확인 필요, 330 초과 어려움 / 빌라 85 초과 어려움 / 다가구 660 초과 어려움", () => {
    expect(easyCheck({ ...base, size: "s330" }, AS_OF).verdict).toBe("check");
    expect(easyCheck({ ...base, size: "over" }, AS_OF).verdict).toBe("unlikely");
    expect(easyCheck({ ...base, building: "villa", size: "s85" }, AS_OF).verdict).toBe("likely");
    expect(easyCheck({ ...base, building: "villa", size: "over" }, AS_OF).verdict).toBe("unlikely");
    expect(easyCheck({ ...base, building: "multi_household", size: "s660" }, AS_OF).verdict).toBe("likely");
    expect(easyCheck({ ...base, building: "multi_household", size: "over" }, AS_OF).verdict).toBe("unlikely");
  });
  it("근생 → 주택: 절반 이상 주거가 아니면 어려움, 모르면 확인 필요, 주차·소방 안내", () => {
    const n = { ...base, building: "ngs_building" as const, size: "s660" as const, violations: ["ngs_housing" as const] };
    expect(easyCheck({ ...n, residentialHalf: "no" }, AS_OF).verdict).toBe("unlikely");
    expect(easyCheck({ ...n, residentialHalf: "unknown" }, AS_OF).verdict).toBe("check");
    const ok = easyCheck({ ...n, residentialHalf: "yes" }, AS_OF);
    expect(ok.verdict).toBe("likely");
    expect(ok.notes.join(" ")).toMatch(/주차장/);
    expect(ok.documents.join(" ")).toMatch(/전입/);
  });
});

describe("1분 자가진단 금액 범위", () => {
  it("범위의 양 끝이 상세 엔진 계산과 정확히 같음 (단독 20㎡ 증축, 10~20㎡ 구간)", () => {
    const r = easyCheck(base, AS_OF)!;
    // 낮은 쪽은 구조·지은 때를 몰라 샌드위치 판넬(0.55)·2000년(잔가율 10%)로, 높은 쪽은 건물 구조(1.0)·2023년(철근콘크리트 3년 경과 0.9325) (2026-12-19)
    const est = (area: number, kind: "unpermitted" | "unreported" = "unpermitted") => estimateCase({
      asOfDate: AS_OF, stdValue: kind === "unreported"
        ? { mode: "estimated", structureIndex: 0.55, usageIndex: 1, locationIndex: 1, residualRate: 0.1 }
        : { mode: "estimated", structureIndex: 1, usageIndex: 1, locationIndex: 1, residualRate: 0.9325 },
      items: [{ id: "x", label: "x", kind, areaSqm: area, previouslyPenalized: false, createsFloorArea: true, smallTestArea: null }],
      penalty: { isResidential: true, areaForSmallTest: null, otherItemsQualifyForReduction: false },
      fine: { priorPenaltyCount: 0, priorPenaltyPaid: 0 }, tax: {}, parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
    });
    // 낮은 쪽은 신고 대상(70%), 높은 쪽은 허가 대상(100%) — 2026-12-16 결정
    expect(r.cost!.total.low).toBe(est(10, "unreported").fine.total + est(10, "unreported").tax.total);
    expect(r.cost!.total.high).toBe(est(20).fine.total + est(20).tax.total);
    expect(r.cost!.total.low).toBeLessThan(r.cost!.total.high);
  });
  it("이행강제금을 낸 횟수만큼 줄고, 5번 이상이면 과태료 0", () => {
    const never = easyCheck(base, AS_OF).cost!.fine.high;
    const two = easyCheck({ ...base, paid: "2" }, AS_OF).cost!.fine.high;
    expect(two).toBeCloseTo((never * 3) / 5, -1);
    expect(easyCheck({ ...base, paid: "5plus" }, AS_OF).cost!.fine).toEqual({ low: 0, high: 0 });
    const unk = easyCheck({ ...base, paid: "unknown" }, AS_OF).cost!.fine;
    expect(unk.low).toBe(0);
    expect(unk.high).toBe(never);
  });
  it("60㎡ 이하 빌라는 감경 반영, 모르면 범위 아래쪽만 감경", () => {
    const v = { ...base, building: "villa" as const, violations: ["balcony" as const] };
    const s60 = easyCheck({ ...v, size: "s60" }, AS_OF).cost!.fine;
    const s85 = easyCheck({ ...v, size: "s85" }, AS_OF).cost!.fine;
    const unk = easyCheck({ ...v, size: "unknown" }, AS_OF).cost!.fine;
    expect(s60.high).toBeLessThan(s85.high);
    expect(unk.low).toBe(s60.low);
    expect(unk.high).toBe(s85.high);
  });
  it("방 쪼개기만 있으면 바닥면적이 늘지 않아 취득세 0", () => {
    const r = easyCheck({ ...base, violations: ["split_units"] }, AS_OF);
    expect(r.cost!.tax).toEqual({ low: 0, high: 0 });
    expect(r.cost!.fine.high).toBeGreaterThan(0);
  });
  it("넓이나 위반 종류를 모르면 금액 없음", () => {
    expect(easyCheck({ ...base, area: "unknown" }, AS_OF).cost).toBeNull();
    expect(easyCheck({ ...base, violations: ["unknown"] }, AS_OF).cost).toBeNull();
  });
  it("건축사에게 넘기는 엔진 입력은 서버 검증을 통과하고 같은 판단을 냄", () => {
    for (const a of [base, { ...base, building: "villa" as const, size: "s60" as const }, { ...base, building: "ngs_building" as const, violations: ["ngs_housing" as const], residentialHalf: "yes" as const, size: "s660" as const }]) {
      const r = easyCheck(a, AS_OF);
      expect(() => EligibilitySchema.parse(r.engine.eligibility)).not.toThrow();
      if (r.engine.estimate) expect(() => EstimateSchema.parse(r.engine.estimate)).not.toThrow();
      const v = checkEligibility(r.engine.eligibility).verdict;
      expect({ likely: "eligible", check: "needs_review", unlikely: "ineligible" }[r.verdict]).toBe(v);
    }
  });
});

describe("증축 비율 범위와 허가 없이 지은 건물 (2026-12-16)", () => {
  it("같은 넓이면 낮은 쪽 과태료는 높은 쪽의 70%", () => {
    // 구조는 건물과 같음, 지은 때는 2021~2023년으로 답해 구조·연도 차이를 줄임 (잔가율 2021년 0.8875 → 763,000 / 2023년 0.9325 → 801,000원/㎡)
    const r = easyCheck({ ...base, area: "a20", partStructure: "same", partBuilt: "recent" }, AS_OF);
    const low = r;
    expect(r.cost!.fine.low).toBeGreaterThan(0);
    // 넓이 구간 양 끝(10㎡, 20㎡)과 비율(0.7, 1.0)을 함께 반영: low/high = 0.7 × 10/20
    expect(low.cost!.fine.low / low.cost!.fine.high).toBeCloseTo((0.35 * 763) / 801, 3);
    expect(r.notes.join(" ")).toMatch(/70%/);
  });
  it("건물 전체·별채: 큰 넓이 구간, 취득세는 건물 전체, 건축사에게는 100%로 넘김", () => {
    const r = easyCheck({ ...base, violations: ["whole_building"], area: "a165" }, AS_OF);
    expect(r.cost).not.toBeNull();
    expect(r.cost!.tax.low).toBeGreaterThan(0);
    const small = easyCheck({ ...base, violations: ["whole_building"], area: "a33" }, AS_OF);
    expect(r.cost!.total.high).toBeGreaterThan(small.cost!.total.high);
    expect(r.engine.estimate!.items[0]).toMatchObject({ kind: "unpermitted", createsFloorArea: true, label: "허가 없이 지은 건물" });
    expect(r.reasons.map((x) => x.text).join(" ")).toMatch(/건물 전체/);
    expect(r.documents.join(" ")).toMatch(/항공사진/);
    expect(r.documents.join(" ")).not.toMatch(/정부24/);
  });
});

describe("QA 피드백 (2026-12-16)", () => {
  const ngs: EasyAnswers = { ...base, building: "ngs_building", size: "s660", residentialHalf: "yes", violations: ["ngs_housing"] };
  it("상가주택 결과에 '다가구주택'이라고 쓰지 않음", () => {
    for (const x of [ngs, { ...ngs, residentialHalf: "no" as const }, { ...ngs, size: "over" as const }]) {
      const text = easyCheck(x, AS_OF).reasons.map((r) => r.text).join(" ");
      expect(text).not.toMatch(/다가구주택/);
      expect(text).toMatch(/상가주택|상가/);
    }
  });
  it("대상 아님이면 안 맞는 이유가 맨 위, 비용은 계산하지 않음", () => {
    for (const x of [{ ...base, building: "villa" as const, size: "over" as const }, { ...base, building: "multi_household" as const, size: "over" as const }, { ...ngs, residentialHalf: "no" as const }]) {
      const r = easyCheck(x, AS_OF);
      expect(r.verdict).toBe("unlikely");
      expect(r.reasons[0]!.tone).toBe("no");
      expect(r.cost).toBeNull();
    }
  });
  it("건축물대장상 아파트·연립주택은 빌라를 골라도 대상 아님", () => {
    for (const registeredAs of ["apartment", "row_house"] as const) {
      const r = easyCheck({ ...base, building: "villa", size: "s60", registeredAs }, AS_OF);
      expect(r.verdict).toBe("unlikely");
      expect(r.reasons[0]!.text).toMatch(registeredAs === "apartment" ? /아파트/ : /연립주택/);
      expect(r.cost).toBeNull();
    }
  });
  it("단독주택인데 '상가에 사람이 삶'을 고르면 확인 필요", () => {
    const r = easyCheck({ ...base, building: "detached", size: "s165", residentialHalf: "yes", violations: ["ngs_housing"] }, AS_OF);
    expect(r.verdict).toBe("check");
    expect(r.reasons.some((x) => /상가로 등록/.test(x.text))).toBe(true);
  });
  it("옥상 + 잘 모르겠음: 옥상으로 금액 계산, 나머지는 확인 안내", () => {
    const both = easyCheck({ ...base, violations: ["rooftop", "unknown"] }, AS_OF);
    const only = easyCheck({ ...base, violations: ["rooftop"] }, AS_OF);
    expect(both.cost).toEqual(only.cost);
    expect(both.notes.some((n) => /다른 위반이 더 있는지/.test(n))).toBe(true);
  });
  it("이행강제금 5회 이상이면 과태료 0원 안내", () => {
    const r = easyCheck({ ...base, paid: "5plus" }, AS_OF);
    expect(r.cost!.fine.high).toBe(0);
    expect(r.fineZero).toBe("all");
    expect(easyCheck({ ...base, paid: "unknown" }, AS_OF).fineZero).toBe("low");
    expect(easyCheck({ ...base, paid: "never" }, AS_OF).fineZero).toBeNull();
  });
});


describe("건축물대장과 답이 다를 때 (QA 2026-12-17)", () => {
  const base = { violations: ["rooftop"], building: "detached", completed: "yes", size: "s165", residentialHalf: "unknown", area: "a20", paid: "never" } as const;
  it("대장이 판매시설·3,699㎡면 가능성 높음이 아니라 확인 필요", () => {
    const r = easyCheck({ ...base, violations: [...base.violations], register: { mainPurpose: "판매시설", floorArea: 3699.34 } });
    expect(r.verdict).toBe("check");
    expect(r.registerConflict).toBe(true);
    expect(r.reasons.map((x) => x.text).join(" ")).toMatch(/판매시설/);
    expect(r.reasons.map((x) => x.text).join(" ")).toMatch(/3,699\.34㎡인데 「165㎡ 이하」를/);
    expect(r.reasons.some((x) => x.tone === "ok" && /165㎡ 이하 기준에 맞습니다/.test(x.text))).toBe(false);
  });
  it("단독주택 대장 200㎡에 165㎡ 이하를 고르면 조례 기준 안내", () => {
    const r = easyCheck({ ...base, violations: [...base.violations], register: { mainPurpose: "단독주택", floorArea: 200 } });
    expect(r.registerConflict).toBe(true);
    expect(r.reasons.some((x) => /조례로 기준을 넓힌 지역/.test(x.text))).toBe(true);
  });
  it("대장과 맞으면 경고 없음", () => {
    const r = easyCheck({ ...base, violations: [...base.violations], register: { mainPurpose: "단독주택", floorArea: 120 } });
    expect(r.registerConflict).toBe(false);
    expect(r.verdict).toBe("likely");
  });
});

describe("늘린 부분 구조 (2026-12-18: 이행강제금 산정 시 구조 선택)", () => {
  const withAddr = { ...base, std: { structure: "rc" as const, landPricePerSqm: 3_000_000 } };
  it("판넬로 지었으면 콘크리트로 본 것보다 금액이 낮다 (주소 있음 — 지수표 계산)", () => {
    const rc = easyCheck({ ...withAddr, partStructure: "same" }, AS_OF);
    const panel = easyCheck({ ...withAddr, partStructure: "panel" }, AS_OF);
    expect(panel.cost!.total.high).toBeLessThan(rc.cost!.total.high);
    // 산정식 화면에 쓰는 계산 결과: 위반 부분 자기 ㎡당 시가표준액 줄이 있고 구조지수 근거가 붙음
    const est = panel.engine.result!;
    const line = est.stdValue.items[0]!.line;
    expect(line.formula).toMatch(/구조 0\.55\(조립식패널조/);
    expect(line.factors!.find((f) => f.name === "구조지수")!.basis).toMatch(/별표 4/);
    expect(panel.basis).toMatchObject({ structure: "panel", fromAddress: true, area: { low: 10, high: 20, mid: 15 } });
  });
  it("주소 없이도 고른 구조의 구조지수로 계산하고, 모르면 건물과 같음(1.0)", () => {
    const unknown = easyCheck({ ...base, partStructure: "unknown" }, AS_OF);
    const block = easyCheck({ ...base, partStructure: "block" }, AS_OF);
    expect(unknown.engine.result!.stdValue.line.formula).toMatch(/구조 1 /);
    expect(block.engine.result!.stdValue.line.formula).toMatch(/구조 0\.6 /);
    expect(block.cost!.total.high).toBeLessThan(unknown.cost!.total.high);
  });
  it("넓이가 안 늘어나는 위반(방 쪼개기)은 구조를 쓰지 않는다", () => {
    const r = easyCheck({ ...base, violations: ["split_units"], partStructure: "panel" }, AS_OF);
    expect(r.engine.result!.stdValue.line.formula).toMatch(/구조 1 /);
    expect(r.basis!.floor).toBe(false);
  });
});

describe("산정식 줄 (fees)", () => {
  it("취득세 산정식은 과세표준 금액과 내역을 괄호로 묶는다", () => {
    const r = easyCheck({ ...base, std: { structure: "rc", landPricePerSqm: 3_000_000 }, partStructure: "panel" }, AS_OF);
    const t = r.engine.result!.tax.lines;
    if (t[0]!.label === "취득세") {
      expect(t[0]!.formula).toMatch(/^과세표준 [\d,]+원 \(= .+\) × 2\.8%$/);
      expect(t[0]!.basis).toMatch(/제10조의4/);
    } else expect(t[0]!.formula).toMatch(/과세표준 [\d,]+원 \(= .+\) ≤ 50만원/);
  });
});

describe("늘린 부분을 지은 때 (2026-12-19: 2023년 고정이라 오래된 증축 금액이 몇 배로 나오던 문제)", () => {
  const addr = { ...base, partStructure: "panel" as const, std: { structure: "brick" as const, landPricePerSqm: 50_000 } };
  it("오래된 판넬 증축은 최근 것보다 훨씬 낮다 (내용연수 10년 → 잔가율 10%)", () => {
    const recent = easyCheck({ ...addr, partBuilt: "recent" }, AS_OF);
    const old = easyCheck({ ...addr, partBuilt: "old" }, AS_OF);
    expect(old.cost!.fine.high).toBeLessThan(recent.cost!.fine.high / 3);
    expect(old.basis!.built).toEqual({ low: 2000, high: 2015, known: true });
    // 산정식에 그 해가 보임
    expect(old.engine.result!.stdValue.items[0]!.line.formula).toMatch(/2015년/);
  });
  it("모르면 높은 쪽은 2023년(예전과 같음), 낮은 쪽은 2000년으로 범위가 넓어진다", () => {
    const unknown = easyCheck(addr, AS_OF);
    const recent = easyCheck({ ...addr, partBuilt: "recent" }, AS_OF);
    const old = easyCheck({ ...addr, partBuilt: "old" }, AS_OF);
    expect(unknown.cost!.fine.high).toBe(recent.cost!.fine.high);
    expect(unknown.cost!.fine.low).toBe(old.cost!.fine.low);
    expect(unknown.basis!.built).toEqual({ low: 2000, high: 2023, known: false });
    expect(unknown.notes.join(" ")).toMatch(/언제 지었는지 몰라/);
  });
  it("구조를 모르면 낮은 쪽만 샌드위치 판넬로, 높은 쪽은 건물 구조 그대로", () => {
    const u = easyCheck({ ...addr, partStructure: "unknown", partBuilt: "recent" }, AS_OF);
    const same = easyCheck({ ...addr, partStructure: "same", partBuilt: "recent" }, AS_OF);
    const panel = easyCheck({ ...addr, partStructure: "panel", partBuilt: "recent" }, AS_OF);
    expect(u.cost!.fine.high).toBe(same.cost!.fine.high);
    expect(u.cost!.fine.low).toBe(panel.cost!.fine.low);
    expect(u.basis!.lowAsPanel).toBe(true);
    // 「건물과 같음」은 답한 것이므로 낮은 쪽도 건물 구조
    expect(same.cost!.fine.low).toBeGreaterThan(panel.cost!.fine.low);
    expect(same.basis!.lowAsPanel).toBe(false);
  });
  it("주소 없이도 그 해의 잔가율로 계산하고, 안 고르면 높은 쪽은 2023년", () => {
    const old = easyCheck({ ...base, partStructure: "panel", partBuilt: "old" }, AS_OF);
    expect(old.engine.result!.stdValue.line.formula).toMatch(/잔가율 0\.1 /);
    const unknown = easyCheck({ ...base, partStructure: "panel" }, AS_OF);
    expect(unknown.engine.result!.stdValue.line.formula).toMatch(/잔가율 0\.73 /);
    expect(old.cost!.fine.high).toBeLessThan(unknown.cost!.fine.high / 3);
    expect(unknown.cost!.fine.low).toBe(old.cost!.fine.low);
    // 넓이가 안 늘어나는 위반은 건물 지은 해를 모르므로 기본값 0.8 그대로
    expect(easyCheck({ ...base, violations: ["split_units"] }, AS_OF).engine.result!.stdValue.line.formula).toMatch(/잔가율 0\.8 /);
  });
  it("넓이가 안 늘어나는 위반은 건물 사용승인 연도로 계산한다 (예전에는 2023년)", () => {
    const b = { ...base, violations: ["split_units" as const], std: { structure: "rc" as const, landPricePerSqm: 3_000_000 } };
    const asNew = easyCheck(b, AS_OF);
    const y1995 = easyCheck({ ...b, std: { ...b.std, builtYear: 1995 } }, AS_OF);
    expect(y1995.cost!.fine.high).toBeLessThan(asNew.cost!.fine.high);
    expect(y1995.engine.result!.stdValue.line.formula).toMatch(/1995년/);
    expect(y1995.basis!.built).toBeNull();
  });
  it("「모름」의 범위는 어떤 답을 골랐을 때의 범위든 포함한다 (주소 유무·구조·지은 때 모든 조합)", () => {
    const addrStd = { structure: "rc" as const, landPricePerSqm: 3_000_000 };
    for (const std of [undefined, addrStd]) for (const ps of [undefined, "same", "unknown", "panel", "rc", "block"] as const) {
      const yearUnknown = easyCheck({ ...base, std, partStructure: ps }, AS_OF).cost!.fine;
      const structUnknown = (pb: "recent" | "mid" | "old") => easyCheck({ ...base, std, partStructure: "unknown", partBuilt: pb }, AS_OF).cost!.fine;
      for (const pb of ["recent", "mid", "old"] as const) {
        const k = easyCheck({ ...base, std, partStructure: ps, partBuilt: pb }, AS_OF).cost!.fine;
        expect(k.low).toBeLessThanOrEqual(k.high);
        expect(k.high).toBeLessThanOrEqual(yearUnknown.high);
        expect(k.low).toBeGreaterThanOrEqual(yearUnknown.low);
        // 구조를 모를 때의 범위도 건물과 같음·판넬을 고른 범위를 포함 (판넬보다 지수가 낮은 구조는 고른 쪽이 더 낮을 수 있음)
        if (ps === "same" || ps === "panel" || ps === "rc") { expect(k.high).toBeLessThanOrEqual(structUnknown(pb).high); expect(k.low).toBeGreaterThanOrEqual(structUnknown(pb).low); }
      }
    }
  });
});

describe("농어가주택 (2026-12-19: 단독주택 아래 선택지 — 용도지수 0.87)", () => {
  const farm = { ...base, building: "farm_house" as const, partStructure: "panel" as const, partBuilt: "old" as const };
  const house = { ...farm, building: "detached" as const };
  it("대상 판정은 단독주택과 같다 (165㎡ 이하 가능, 165~330 확인, 330 초과 대상 아님)", () => {
    expect(easyCheck(farm, AS_OF).verdict).toBe("likely");
    expect(easyCheck({ ...farm, size: "s330" }, AS_OF).verdict).toBe("check");
    expect(easyCheck({ ...farm, size: "over" }, AS_OF).verdict).toBe("unlikely");
    expect(easyCheck(farm, AS_OF).engine.eligibility.buildingType).toBe("detached");
    expect(easyCheck(farm, AS_OF).reasons.some((x) => /농어가주택 연면적 165㎡ 이하 기준에 맞습니다/.test(x.text))).toBe(true);
  });
  it("주소가 있으면 지수표의 전업농어가주택 0.87로 계산해 일반 주택(0.91)보다 낮다", () => {
    const std = { structure: "brick" as const, landPricePerSqm: 50_000 };
    const f = easyCheck({ ...farm, std }, AS_OF);
    const h = easyCheck({ ...house, std }, AS_OF);
    expect(f.engine.result!.stdValue.items[0]!.line.formula).toMatch(/용도 0\.87\(전업농어가주택/);
    expect(h.engine.result!.stdValue.items[0]!.line.formula).toMatch(/용도 0\.91/);
    expect(f.cost!.fine.high).toBeLessThan(h.cost!.fine.high);
  });
  it("주소가 없어도 용도지수 0.87을 쓰고, 전업 농어가만 해당한다고 안내한다", () => {
    const f = easyCheck(farm, AS_OF);
    expect(f.engine.result!.stdValue.line.formula).toMatch(/용도 0\.87 /);
    expect(f.notes.join(" ")).toMatch(/전업으로 하는 집만/);
    expect(easyCheck(house, AS_OF).engine.result!.stdValue.line.formula).toMatch(/용도 1 /);
  });
  it("대장 주용도가 농가주택이면 단독주택을 골라도 0.87 (예전과 같음)", () => {
    const r = easyCheck({ ...house, register: { mainPurpose: "단독주택 / 농가주택", floorArea: 100 }, std: { structure: "brick", landPricePerSqm: 50_000 } }, AS_OF);
    expect(r.engine.result!.stdValue.items[0]!.line.formula).toMatch(/용도 0\.87/);
  });
});
