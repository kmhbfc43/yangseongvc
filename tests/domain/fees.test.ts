import { describe, expect, it } from "vitest";
import { estimateCase, penaltyPerRound, specialActFine, acquisitionTax, stdValuePerSqm, type ViolationItem } from "@/domain";

const item = (o: Partial<ViolationItem> = {}): ViolationItem => ({
  id: "v1",
  label: "옥상 판넬 증축",
  kind: "unpermitted",
  areaSqm: 14.94,
  previouslyPenalized: true,
  createsFloorArea: true,
  ...o,
});

describe("이행강제금 1회분 (건축법 제80조)", () => {
  it("무허가 증축 100%, 60㎡ 이하 주거 50% 감경", () => {
    const r = penaltyPerRound(500_000, [item()], { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 });
    // 500,000 × 50% × 14.94 × 100% = 3,735,000 → × 0.5 = 1,867,500
    expect(r.total).toBe(1_867_500);
  });

  it("60㎡ 초과면 감경 없음", () => {
    const r = penaltyPerRound(500_000, [item()], { isResidential: true, areaForSmallTest: 75 });
    expect(r.total).toBe(3_735_000);
  });

  it("세대별 면적으로 감경 판단", () => {
    const r = penaltyPerRound(
      500_000,
      [item({ id: "a", areaSqm: 10, smallTestArea: 50 }), item({ id: "b", areaSqm: 10, smallTestArea: 70 })],
      { isResidential: true, areaForSmallTest: null, smallResidentialReduction: 0.5 },
    );
    // a: 2,500,000 × 0.5 = 1,250,000 ; b: 2,500,000
    expect(r.total).toBe(3_750_000);
  });

  it("건폐율 초과 80%, 무신고 70%, 조례 하한 60%", () => {
    const ctx = { isResidential: false, areaForSmallTest: null };
    expect(penaltyPerRound(1_000_000, [item({ kind: "bcr_excess", areaSqm: 10 })], ctx).total).toBe(4_000_000);
    expect(penaltyPerRound(1_000_000, [item({ kind: "unreported", areaSqm: 10 })], ctx).total).toBe(3_500_000);
    const low = penaltyPerRound(1_000_000, [item({ kind: "unpermitted", areaSqm: 10, ordinanceRate: 0.4 })], ctx);
    expect(low.total).toBe(3_000_000); // clamped to 0.6
    expect(low.warnings.join()).toMatch(/0.6/);
  });

  it("기타 위반(제2호)은 50%를 곱하지 않고 시가표준액의 비율만 적용", () => {
    const r = penaltyPerRound(1_000_000, [item({ kind: "other", areaSqm: 10, otherShare: 0.1 })], { isResidential: false, areaForSmallTest: null });
    expect(r.total).toBe(1_000_000); // 1,000,000 × 10㎡ × 10%
  });

  it("영리 가중 100%", () => {
    const r = penaltyPerRound(1_000_000, [item({ areaSqm: 10 })], { isResidential: false, areaForSmallTest: null, aggravation: 1 });
    expect(r.total).toBe(10_000_000);
  });
});

describe("과태료 (특정건축물법 제9조)", () => {
  const round = penaltyPerRound(500_000, [item()], { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 });

  it("부과 이력 없음 → 5회분", () => {
    const r = specialActFine(
      penaltyPerRound(500_000, [item({ previouslyPenalized: false })], { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 }),
      { priorPenaltyCount: 0, priorPenaltyPaid: 0 },
    );
    expect(r.total).toBe(9_337_500);
  });

  it("2회 부과, 485만원 납부 → 5회분 − 기납부", () => {
    expect(specialActFine(round, { priorPenaltyCount: 2, priorPenaltyPaid: 4_850_000 }).total).toBe(4_487_500);
  });

  it("5회 이상 부과 → 0원", () => {
    expect(specialActFine(round, { priorPenaltyCount: 5, priorPenaltyPaid: 9_000_000 }).total).toBe(0);
  });

  it("기납부액이 5회분보다 많아도 음수가 되지 않음", () => {
    expect(specialActFine(round, { priorPenaltyCount: 4, priorPenaltyPaid: 99_000_000 }).total).toBe(0);
  });

  it("기부과 + 추가 위반: 추가분은 5회분 전액", () => {
    const r = penaltyPerRound(
      500_000,
      [item({ id: "old" }), item({ id: "new", areaSqm: 10, previouslyPenalized: false, smallTestArea: 45 })],
      { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 },
    );
    const f = specialActFine(r, { priorPenaltyCount: 2, priorPenaltyPaid: 4_850_000 });
    // old: 4,487,500 ; new: 500,000×0.5×10×1×0.5 = 1,250,000 × 5 = 6,250,000
    expect(f.total).toBe(4_487_500 + 6_250_000);
  });

  it("전세사기피해주택 매수 → 신규분 과태료 0", () => {
    const r = penaltyPerRound(500_000, [item({ previouslyPenalized: false })], { isResidential: true, areaForSmallTest: 45 });
    expect(specialActFine(r, { priorPenaltyCount: 0, priorPenaltyPaid: 0, jeonseVictimPurchase: true }).total).toBe(0);
  });
});

describe("취득세 (원시취득)", () => {
  it("2.8% + 교육세 0.16% (10원 미만 절사), 농특세 비과세", () => {
    const t = acquisitionTax(500_000, [item()], { ruralTaxExempt: true });
    expect(t.base).toBe(7_470_000);
    expect(t.acquisition).toBe(209_160);
    expect(t.edu).toBe(11_950);
    expect(t.rural).toBe(0);
  });
  it("농특세 0.2%", () => {
    expect(acquisitionTax(500_000, [item()], {}).rural).toBe(14_940);
  });
  it("50만원 이하 면세점", () => {
    expect(acquisitionTax(100_000, [item({ areaSqm: 4 })], {}).total).toBe(0);
  });
  it("면적 증가 없는 용도변경 → 과세 없음 + 경고", () => {
    const t = acquisitionTax(500_000, [item({ createsFloorArea: false, kind: "other" })], {});
    expect(t.total).toBe(0);
    expect(t.warnings.join()).toMatch(/간주취득/);
  });
});

describe("시가표준액", () => {
  it("추정치는 2026 기준액 86만원 사용, 천원 미만 절사", () => {
    const s = stdValuePerSqm({ mode: "estimated", structureIndex: 0.65, usageIndex: 1, locationIndex: 1.12, residualRate: 0.71 });
    // 860,000 × 0.65 × 1.12 × 0.71 = 444,516.8 → 444,000
    expect(s.perSqm).toBe(444_000);
    expect(s.estimated).toBe(true);
  });
});

describe("통합 — 기존 초안 샘플 사건 재계산", () => {
  it("초안은 '잔여 0원'이었으나 법 기준으로는 과태료가 남음", () => {
    const e = estimateCase({
      stdValue: { mode: "estimated", structureIndex: 0.65, usageIndex: 1, locationIndex: 1.12, residualRate: 0.71 },
      items: [item()],
      penalty: { isResidential: true, areaForSmallTest: 45, smallResidentialReduction: 0.5 },
      fine: { priorPenaltyCount: 2, priorPenaltyPaid: 4_850_000 },
      tax: { ruralTaxExempt: true },
      parking: { unitIncreasingMajorRepair: false, neighborhoodFacilityHousing: false },
    });
    // round: 444,000×0.5×14.94×1×0.5 = 1,658,340 ; fine = 8,291,700 − 4,850,000 = 3,441,700
    expect(e.penaltyPerRound.total).toBe(1_658_340);
    expect(e.fine.total).toBe(3_441_700);
    expect(e.total).toBeGreaterThan(3_441_700);
    expect(e.warnings.some((w) => w.includes("추정치"))).toBe(true);
  });
});

describe("2026-12-19 점검: 기부과 표시 누락·대수선 기준 면적 경고", () => {
  const ctx = { isResidential: true, areaForSmallTest: 100 };
  it("부과 이력을 넣었는데 기부과 항목이 없으면 기납부액을 빼지 않았다고 경고한다", () => {
    const p = penaltyPerRound(500_000, [item({ previouslyPenalized: false })], ctx);
    const f = specialActFine(p, { priorPenaltyCount: 2, priorPenaltyPaid: 3_000_000 });
    expect(f.total).toBe(p.total * 5);
    expect(f.warnings.join(" ")).toMatch(/기부과.*표시한 위반 항목이 없어/);
    // 표시가 있으면 경고 없음, 기납부액 차감
    const marked = specialActFine(penaltyPerRound(500_000, [item()], ctx), { priorPenaltyCount: 2, priorPenaltyPaid: 3_000_000 });
    expect(marked.total).toBe(p.total * 5 - 3_000_000);
    expect(marked.warnings.join(" ")).not.toMatch(/표시한 위반 항목이 없어/);
  });
  it("대수선·용도변경 항목이 있으면 건물 전체 기준 해석을 경고하고, 증축만 있으면 경고하지 않는다", () => {
    const other = penaltyPerRound(500_000, [item({ kind: "other", createsFloorArea: false, otherShare: 0.1 })], ctx);
    expect(other.warnings.join(" ")).toMatch(/건축물 전체 시가표준액/);
    expect(penaltyPerRound(500_000, [item()], ctx).warnings.join(" ")).not.toMatch(/건축물 전체 시가표준액/);
  });
});
