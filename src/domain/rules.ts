/**
 * Legal constants used by the calculation engine.
 *
 * Every number lives here — nowhere else — so a licensed architect can review one file.
 * `status`:
 *   "statute"  – read from the statute text (still confirm against law.go.kr before launch)
 *   "official" – from a government notice / guide
 *   "practice" – common practice or interpretation; needs professional confirmation
 *   "default"  – a placeholder default that local ordinances (조례) can change per 시·군·구
 */
export type RuleStatus = "statute" | "official" | "practice" | "default";

export interface Rule<T> {
  value: T;
  source: string;
  status: RuleStatus;
  note?: string;
}

export const RULES_VERSION = "2026-12-19.1";

export const RULES = {
  // ── 특정건축물 정리에 관한 특별조치법 (법률 제21820호) ─────────────────────────
  lawEffectiveFrom: {
    value: "2026-12-17",
    source: "특정건축물법 부칙 제1조 (공포 후 6개월)",
    status: "statute",
  } as Rule<string>,
  filingWindowEnd: {
    value: "2028-06-16",
    source: "특정건축물법 부칙 제2조 (시행일부터 18개월)",
    status: "statute",
    note: "부칙 제3조: 만료 전 신고 접수된 건은 만료 후에도 계속 적용",
  } as Rule<string>,
  completionCutoff: {
    value: "2023-12-31",
    source: "특정건축물법 제3조 제1항 본문",
    status: "statute",
  } as Rule<string>,
  residentialRatioMin: {
    value: 0.5,
    source: "특정건축물법 제2조 제1항 제2호 (연면적의 100분의 50 이상 주거용)",
    status: "statute",
  } as Rule<number>,
  multiUnitExclusiveAreaMax: {
    value: 85,
    source: "특정건축물법 제3조 제1항 제1호 (다세대 세대당 전용 85㎡ 이하, 미승인 증축·대수선 부분 포함)",
    status: "statute",
    note: "시행령 제2조: 주택법 제2조제6호 후단 주거전용면적 기준",
  } as Rule<number>,
  partialUnitExclusion: {
    value: true,
    source: "건축사 검토(2026.12.10, A5): 일부 세대만 85㎡ 초과 시 해당 세대만 제외",
    status: "practice",
  } as Rule<boolean>,
  detachedFloorAreaMax: {
    value: 165,
    source: "특정건축물법 제3조 제1항 제2호 가목",
    status: "statute",
  } as Rule<number>,
  detachedFloorAreaOrdinanceCeiling: {
    value: 330,
    source: "특정건축물법 제3조 제1항 제2호 가목 단서 (조례로 330㎡ 이하까지)",
    status: "statute",
    note: "부칙 제4조: 조례가 없으면 165㎡",
  } as Rule<number>,
  multiHouseholdFloorAreaMax: {
    value: 660,
    source: "특정건축물법 제3조 제1항 제2호 나목 (다가구 연면적 660㎡ 이하)",
    status: "statute",
  } as Rule<number>,
  minRoadWidthM: {
    value: 3,
    source: "특정건축물법 제6조 제1항 제2호 (도로 너비 3m 이상)",
    status: "statute",
  } as Rule<number>,
  reviewDays: {
    value: 30,
    source: "특정건축물법 제6조 제1항 (신고일부터 30일 이내 건축위원회 심의 후 사용승인)",
    status: "statute",
  } as Rule<number>,
  fineMultiplier: {
    value: 5,
    source: "특정건축물법 제9조 (건축법 제80조에 따라 산정한 이행강제금의 5회분)",
    status: "statute",
  } as Rule<number>,
  fineNoneAtPriorCount: {
    value: 5,
    source: "특정건축물법 제9조 제2항 (5회 미만 부과 이력 → 5회분 − 기납부액). 5회 이상이면 과태료 없음",
    status: "official",
    note: "국토부 보도자료(2026.12.1) 요지. 추가 위반이 있으면 제9조 제1항 제2호로 추가분 별도 산정",
  } as Rule<number>,

  // ── 건축법 제80조 (이행강제금) ─────────────────────────────────────────────
  penaltyBaseShareOfStdValue: {
    value: 0.5,
    source: "건축법 제80조 제1항 제1호 (1㎡당 시가표준액의 100분의 50 × 위반면적)",
    status: "statute",
  } as Rule<number>,
  penaltyRates: {
    value: { bcr_excess: 0.8, far_excess: 0.9, unpermitted: 1.0, unreported: 0.7 },
    source: "건축법 시행령 제115조의3 제1항 제1~4호",
    status: "statute",
    note: "조례로 낮출 수 있으나 0.6 이상",
  } as Rule<Record<"bcr_excess" | "far_excess" | "unpermitted" | "unreported", number>>,
  penaltyRateOrdinanceFloor: {
    value: 0.6,
    source: "건축법 시행령 제115조의3 제1항 단서",
    status: "statute",
  } as Rule<number>,
  otherViolationMaxShareOfStdValue: {
    value: 0.1,
    source: "건축법 제80조 제1항 제2호 (시가표준액의 100분의 10 범위, 시행령 별표 15)",
    status: "statute",
    note: "용도변경·대수선 등 위반별 금액은 별표 15 — 건축사가 항목별 비율을 입력",
  } as Rule<number>,
  smallResidentialAreaMax: {
    value: 60,
    source: "건축법 제80조 제1항 단서 (연면적 60㎡ 이하 주거용, 공동주택은 세대면적 기준)",
    status: "statute",
    note: "85㎡로 상향하는 개정안이 발의된 이력이 있음 — 시행 여부 확인",
  } as Rule<number>,
  smallResidentialMaxReduction: {
    value: 0.5,
    source: "건축법 제80조 제1항 단서 (2분의 1 범위에서 조례로 정하는 금액)",
    status: "default",
    note: "실제 감경률은 시·군·구 건축조례에 따름. 기본값은 최대치(50%)",
  } as Rule<number>,
  aggravationMax: {
    value: 1.0,
    source: "건축법 제80조 제2항, 시행령 제115조의3 제2항 (영리목적 위반면적 50㎡ 초과 등 → 100% 범위 가중)",
    status: "statute",
    note: "위반행위 후 소유권이 변경된 경우 제외",
  } as Rule<number>,

  // ── 시가표준액 (지방세법) ──────────────────────────────────────────────────
  newBuildBasePriceResidentialByYear: {
    value: { 2025: 840_000, 2026: 860_000 } as Record<number, number>,
    source: "연도별 건축물 시가표준액 조사·산정기준 (주거용 건물신축가격기준액)",
    status: "official",
    note: "새 연도 고시가 나오면 여기에 추가. 엔진은 공식값 직접 입력을 우선함",
  } as Rule<Record<number, number>>,
  /** 유형별 건물신축가격기준액 (용도지수 표의 Ⅰ~Ⅳ 구분과 같음) */
  newBuildBasePriceByGroupYear: {
    value: {
      residential: { 2025: 840_000, 2026: 860_000 },
      commercial: { 2025: 830_000, 2026: 860_000 },
      industrial: { 2025: 820_000, 2026: 840_000 },
      agricultural: { 2025: 630_000, 2026: 640_000 },
    } as Record<"residential" | "commercial" | "industrial" | "agricultural", Record<number, number>>,
    source: "연도별 건축물 시가표준액 조사·산정기준 (유형별 건물신축가격기준액)",
    status: "official",
    note: "2026년: 주거용·상업용 860,000 / 공업용 840,000 / 농수산용 640,000원/㎡. 새 연도 고시가 나오면 네 줄 모두 추가",
  } as Rule<Record<"residential" | "commercial" | "industrial" | "agricultural", Record<number, number>>>,
  stdValueYearSwitchMonth: {
    value: 6,
    source: "건축사 검토(2026.12.10, B6): 2027년 5월까지는 2026년 시가표준액, 2027년 6월부터는 2027년 시가표준액",
    status: "practice",
    note: "매년 6월 1일부터 그 해 시가표준액 적용",
  } as Rule<number>,

  // ── 취득세 (지방세법) ─────────────────────────────────────────────────────
  acquisitionTaxRateOriginal: {
    value: 0.028,
    source: "지방세법 제11조 제1항 제3호 (원시취득 1천분의 28)",
    status: "statute",
  } as Rule<number>,
  localEduTaxRate: {
    value: 0.0016,
    source: "지방세법 제151조 ((표준세율 − 2%) × 20% = 0.16%)",
    status: "statute",
  } as Rule<number>,
  ruralSpecialTaxRate: {
    value: 0.002,
    source: "농어촌특별세법 제5조 (2% 세율 적용 취득세액의 10% = 0.2%)",
    status: "statute",
    note: "국민주택규모(전용 85㎡) 이하 주택 비과세 해당 여부는 세무사 확인",
  } as Rule<number>,
  acquisitionTaxExemptThreshold: {
    value: 500_000,
    source: "지방세법 제17조 (취득가액 50만원 이하 면세점)",
    status: "statute",
  } as Rule<number>,

  // ── 시·군·구 조례 (주소의 시·군 이름으로 찾음) ─────────────────────────────
  localOrdinances: {
    value: {
      부천시: { detachedFloorAreaMax: 330, parkingCostReduction: 0.5 },
    } as Record<string, { detachedFloorAreaMax?: number; parkingCostReduction?: number }>,
    source: "부천시 원미구 「특정건축물 정리법 안내」 안내문 (2026.12): 단독주택 330㎡ 이하(부천시 조례로 확대), 주차장 설치 의무가 생기면 비용 50% 감액",
    status: "official",
    note: "조례 원문 대조 전. 주차장 50% 감액은 아직 비용 계산에 넣지 않음 (LEGAL_REVIEW J4)",
  } as Rule<Record<string, { detachedFloorAreaMax?: number; parkingCostReduction?: number }>>,
} as const;

/** 주소에 든 시·군 이름으로 그 지자체 조례 값을 찾음 (예: "경기도 부천시 원미구 …" → 부천시) */
export function localOrdinance(address: string | null | undefined): { name: string; detachedFloorAreaMax?: number; parkingCostReduction?: number } | null {
  if (!address) return null;
  for (const [name, v] of Object.entries(RULES.localOrdinances.value)) {
    if (address.split(/\s+/).includes(name)) return { name, ...v };
  }
  return null;
}

export type ViolationRateKey = keyof typeof RULES.penaltyRates.value;
