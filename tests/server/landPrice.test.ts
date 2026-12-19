import { describe, expect, it, vi } from "vitest";
import { landPriceFor } from "@/server/landPrice";
import { stdValuePerSqm } from "@/domain";

const PNU = "5277040022103310000";

describe("개별공시지가 → 위치지수 (현장조사 저장 시 자동)", () => {
  it("기준일 연도 공시지가", async () => {
    const f = vi.fn(async (_p: string, y: number) => (y === 2026 ? [{ year: 2026, pricePerSqm: 41_300 }] : []));
    expect(await landPriceFor(PNU, "2026-12-19", {}, f)).toEqual({ pricePerSqm: 41_300, year: 2026 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("올해 값이 아직 없으면 전년도", async () => {
    const f = vi.fn(async (_p: string, y: number) => (y === 2025 ? [{ year: 2025, pricePerSqm: 39_800 }] : []));
    expect(await landPriceFor(PNU, "2026-03-02", {}, f)).toEqual({ pricePerSqm: 39_800, year: 2025 });
  });
  it("조회 실패(브이월드 점검 등)나 잘못된 PNU면 null — 저장은 막지 않음", async () => {
    expect(await landPriceFor(PNU, "2026-12-19", {}, async () => { throw new Error("maintenance"); })).toBeNull();
    expect(await landPriceFor("123", "2026-12-19", {}, async () => [{ year: 2026, pricePerSqm: 1 }])).toBeNull();
    expect(await landPriceFor(PNU, "2026-12-19", {}, async () => [])).toBeNull();
  });
  it("산정근거에 공시 연도와 구간이 남는다", () => {
    const r = stdValuePerSqm({ mode: "computed", structure: "brick", usage: "housing", landPricePerSqm: 41_300, landPriceYear: 2026 }, "2026-12-19");
    expect(r.line.formula).toContain("2026년 개별공시지가 41,300원/㎡");
    expect(r.warnings.join(" ")).not.toContain("공시지가가 없어");
  });
});

import { saveSurvey } from "@/server/cases";

/** cases 표 하나만 흉내 내는 최소 Supabase */
function fakeSb(row: { filed_at: string | null; pnu: string | null }) {
  const updates: Record<string, unknown>[] = [];
  const sb = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: (patch: Record<string, unknown>) => { updates.push(patch); return { eq: () => ({ select: async () => ({ data: [{ id: "c1" }], error: null }) }) }; },
    }),
  };
  return { sb: sb as never, updates };
}

const elig = { buildingType: "detached", completedByCutoff: "yes", legalTotalArea: 80, legalResidentialArea: 80, units: [], violations: [], zones: [], roadWidthM: 4 } as never;
const est = (lp?: number) => ({
  stdValue: { mode: "computed" as const, structure: "brick" as const, usage: "housing" as const, ...(lp ? { landPricePerSqm: lp } : {}) },
  items: [{ id: "a", label: "옥탑", kind: "unpermitted" as const, areaSqm: 10, previouslyPenalized: false, createsFloorArea: true }],
  penalty: { isResidential: true, areaForSmallTest: null }, fine: { priorPenaltyCount: 0, priorPenaltyPaid: 0 }, tax: {}, parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
}) as never;

describe("현장조사 저장: 공시지가가 비면 필지 공시지가로 위치지수", () => {
  it("채워서 저장하고 산정근거에 표시", async () => {
    const { sb, updates } = fakeSb({ filed_at: "2026-12-18", pnu: PNU });
    const lp = vi.fn(async () => ({ pricePerSqm: 41_300, year: 2026 }));
    await saveSurvey(sb, "c1", { eligibility: elig, estimate: est() } as never, { landPrice: lp });
    expect(lp).toHaveBeenCalledWith(PNU, "2026-12-18", expect.anything());
    const inputs = updates[0]!.estimate_inputs as { stdValue: { landPricePerSqm: number; landPriceYear: number } };
    expect(inputs.stdValue).toMatchObject({ landPricePerSqm: 41_300, landPriceYear: 2026 });
    expect(JSON.stringify(updates[0]!.estimate)).toContain("2026년 개별공시지가 41,300원");
  });
  it("건축사가 넣은 공시지가는 그대로", async () => {
    const { sb } = fakeSb({ filed_at: "2026-12-18", pnu: PNU });
    const lp = vi.fn();
    await saveSurvey(sb, "c1", { eligibility: elig, estimate: est(500_000) } as never, { landPrice: lp as never });
    expect(lp).not.toHaveBeenCalled();
  });
  it("필지가 없거나 조회가 안 되면 위치지수 1로 저장 (막지 않음)", async () => {
    const { sb, updates } = fakeSb({ filed_at: null, pnu: null });
    await saveSurvey(sb, "c1", { eligibility: elig, estimate: est() } as never, { landPrice: vi.fn(async () => null) });
    expect(JSON.stringify(updates[0]!.estimate)).toContain("공시지가 없음");
  });
});

import { savePlan } from "@/server/cases";

describe("변경 후 양성화 내역 저장", () => {
  const sbWith = (building: Record<string, unknown>) => {
    const updates: Record<string, unknown>[] = [];
    const sb = { from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { building, filed_at: "2026-12-18", pnu: null }, error: null }) }) }),
      update: (patch: Record<string, unknown>) => { updates.push(patch); return { eq: () => ({ select: async () => ({ data: [{ id: "c1" }], error: null }) }) }; },
    }) };
    return { sb: sb as never, updates };
  };
  const item = { floor: "옥탑", label: "옥탑방", kind: "unpermitted" as const, area: 20, structure: "" as const, usage: "" as const, createsFloorArea: true, addsFootprint: false, addsStorey: false };
  it("다른 현장조사 값은 두고 plan만 바꿈", async () => {
    const { sb, updates } = sbWith({ form: { v: 1 }, prefillConfirmed: true });
    const plan = await savePlan(sb, "c1", { items: [item] });
    expect(updates[0]!.building).toEqual({ form: { v: 1 }, prefillConfirmed: true, plan });
  });
  it("현장조사 저장이 예비 내역을 지우지 않음", async () => {
    const { sb, updates } = sbWith({ plan: { items: [item], updatedAt: "2026-12-19T00:00:00Z" } });
    await saveSurvey(sb, "c1", { eligibility: elig, building: { form: { v: 1 } } } as never);
    expect(updates[0]!.building).toEqual({ plan: { items: [item], updatedAt: "2026-12-19T00:00:00Z" }, form: { v: 1 } });
  });
  it("막힌 사건(RLS로 0줄)은 거부", async () => {
    const sb = { from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }),
    }) } as never;
    await expect(savePlan(sb, "c1", { items: [] })).rejects.toThrow("forbidden");
  });
});
