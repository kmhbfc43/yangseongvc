import { RULES, RULES_VERSION, type ViolationRateKey } from "./rules";
import { ADJUSTMENTS, locationIndex, residualRate, STD_TABLE_SOURCE, STRUCTURES, USAGE_GROUP_LABEL, USAGES, type AdjustKey, type StructureKey, type UsageGroup, type UsageKey } from "./stdValueTables";

/* ────────────────────────────── helpers ────────────────────────────── */

const floorTo = (n: number, unit: number) => Math.floor(n / unit) * unit;
const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

export interface Line {
  label: string;
  amount: number;
  formula: string;
  basis: string;
  /** 시가표준액 줄: 곱한 요소마다 값·설명·근거 (산정근거 표에 씀) */
  factors?: LineFactor[];
}
export interface LineFactor { name: string; text: string; index: number; basis: string; overridden?: boolean }

/** 시가표준액 요소별 근거 (행안부 훈령 제417호 별표·조문) */
export const STD_FACTOR_BASIS = {
  base: "건물신축가격기준액 (연도별 건축물 시가표준액 조사·산정기준, 행정안전부 고시)",
  structure: "구조지수 — 훈령 제417호 별표 4",
  usage: "용도지수 — 훈령 제417호 별표 5",
  location: "위치지수 — 훈령 제417호 별표 6 (개별공시지가 구간)",
  residual: "경과연수별 잔가율 — 훈령 제417호 별표 7 (증축 부분은 증축연도를 신축연도로, 제20조 제3항)",
  adjustment: "가감산율 — 훈령 제417호 별표 8",
  rounding: "1㎡당 금액 천원 미만 절사 — 훈령 제417호 제19조 제1항",
} as const;

/* ─────────────────────── 1) 1㎡당 시가표준액 ─────────────────────── */

export type StdValueInput =
  | {
      /** 위택스나 시·군·구청 과세자료 등에서 확인한 공식 1㎡당 시가표준액 (권장) */
      mode: "official";
      perSqm: number;
      /** 그 값이 몇 년도 시가표준액인지 (기준일과 맞는지 검증용) */
      valueYear?: number;
    }
  | {
      /**
       * 행안부 산정기준 지수를 건축사가 직접 입력해 추정.
       * 지수표는 앱에 하드코딩하지 않음 — 고시 원문에서 확인 후 입력.
       */
      mode: "estimated";
      basePrice?: number; // 미입력 시 기준일에 해당하는 연도의 주거용 기준액
      structureIndex: number;
      usageIndex: number;
      locationIndex: number;
      residualRate: number; // 경과연수별 잔가율
      adjustment?: number; // 가감산율
      /** 산정근거 표에 보일 지수별 설명 (없으면 "직접 입력·가정값") */
      notes?: { structure?: string; usage?: string; location?: string; residual?: string };
    }
  | {
      /**
       * 지수표로 계산 (stdValueTables.ts — 행안부 훈령 별표 4~7).
       * 위반 항목마다 구조·지은 해가 다르면 항목의 structure·builtYear가 우선 (증축연도를 신축연도로, 훈령 제20조 제3항)
       */
      mode: "computed";
      basePrice?: number;
      structure: StructureKey;
      usage: UsageKey;
      /** 건물 부속토지 ㎡당 개별공시지가 (원). 없으면 위치지수 1.00 */
      landPricePerSqm?: number | null;
      /** 공시지가 기준연도 (표시용) */
      landPriceYear?: number | null;
      /** 신축(또는 증축) 연도. 없으면 경과연수 0 */
      builtYear?: number | null;
      adjustment?: number;
      /** 가감산율의 근거 항목 (별표 8) — 화면·서류 표시용, 계산은 adjustment */
      adjustKeys?: AdjustKey[];
      /** 건축사가 직접 고친 지수 (표 값 대신 사용) */
      overrides?: IndexOverrides;
    };

/** 지수표 값 대신 쓸 직접 입력 지수 */
export interface IndexOverrides { structure?: number; usage?: number; location?: number; residual?: number }

/** 시가표준액 한 줄의 각 요소: 화면에 「텍스트 · 지수」로 보여 주고 계산식에도 씀 */
export interface StdFactor { key: "base" | "structure" | "usage" | "location" | "residual" | "adjustment"; name: string; text: string; index: number; table: number; overridden: boolean }
export interface StdBreakdown { year: number; base: number; factors: StdFactor[]; perSqm: number; age: number; warnings: string[] }

/** 기준일에 맞는 신축가격기준액 연도·금액 */
export function basePriceFor(asOfDate?: string | null, group: UsageGroup = "residential"): { year: number; base: number; note: string | null } {
  const table = RULES.newBuildBasePriceByGroupYear.value[group];
  const latestYear = Math.max(...Object.keys(table).map(Number));
  let year = asOfDate ? stdValueYearFor(asOfDate) : latestYear;
  let note: string | null = null;
  if (table[year] == null) { note = `${year}년 건물신축가격기준액이 아직 등록되지 않아 ${latestYear}년 값으로 계산했습니다.`; year = latestYear; }
  return { year, base: table[year]!, note };
}

/** 지수표 계산의 요소별 내역 (구조·용도·위치·연도·가감). 표 값에 직접 입력 지수를 덮어씀 */
export function stdBreakdown(p: {
  base: number; year: number; structure: StructureKey; usage: UsageKey; landPricePerSqm?: number | null; landPriceYear?: number | null;
  builtYear?: number | null; adjustment?: number; adjustKeys?: readonly AdjustKey[]; overrides?: IndexOverrides; label?: string;
}): StdBreakdown {
  const warnings: string[] = [];
  const label = p.label ?? "건물";
  const ov = p.overrides ?? {};
  const st = STRUCTURES[p.structure];
  const ut = USAGES[p.usage];
  const loc = p.landPricePerSqm != null && p.landPricePerSqm > 0 ? locationIndex(p.landPricePerSqm) : null;
  if (!loc && ov.location == null) warnings.push("개별공시지가가 없어 위치지수 1.00으로 계산했습니다 — 주소로 토지 정보를 불러오면 정확해집니다.");
  const age = p.builtYear ? Math.max(0, p.year - p.builtYear) : 0;
  if (!p.builtYear && ov.residual == null) warnings.push(`${label}: 지은 해를 몰라 경과연수 0년(잔가율 100%)으로 계산했습니다.`);
  const rr = residualRate(p.structure, age);
  const adj = p.adjustment ?? 1;
  const f = (key: StdFactor["key"], name: string, text: string, table: number, o?: number): StdFactor =>
    ({ key, name, text, table, index: o != null && o > 0 ? o : table, overridden: o != null && o > 0 && o !== table });
  const factors: StdFactor[] = [
    f("structure", "구조", st.label, st.index, ov.structure),
    f("usage", "용도", ut.label, ut.index, ov.usage),
    f("location", "위치", loc ? `${p.landPriceYear ? `${p.landPriceYear}년 ` : ""}개별공시지가 ${Math.round(p.landPricePerSqm!).toLocaleString("ko-KR")}원/㎡ (${loc.bracket})` : "공시지가 없음", loc?.index ?? 1, ov.location),
    f("residual", "연도", p.builtYear ? `${p.builtYear}년 · ${age}년 경과 (내용연수 ${st.life}년, 매년 ${(st.rate * 100).toFixed(2)}%)` : "지은 해 모름", rr, ov.residual),
    f("adjustment", "가감", adj === 1 ? "가감산 없음" : p.adjustKeys?.length
      ? p.adjustKeys.map((k) => `${ADJUSTMENTS[k].label} ${ADJUSTMENTS[k].rate > 0 ? "+" : ""}${Math.round(ADJUSTMENTS[k].rate * 100)}%`).join(", ")
      : "가감산율 직접 입력", adj),
  ];
  const perSqm = Math.max(1000, floorTo(factors.reduce((x, y) => x * y.index, p.base), 1000));
  const g = USAGE_GROUP_LABEL[ut.group];
  return { year: p.year, base: p.base, factors: [{ key: "base", name: "기준액", text: `${p.year}년 ${g} 건물신축가격기준액`, index: p.base, table: p.base, overridden: false }, ...factors], perSqm, age, warnings };
}

/**
 * 기준일(과태료 부과 시점, 보통 신고일)에 적용되는 시가표준액 연도.
 * 건축사 검토(B6): 매년 6월부터 그 해 값, 5월까지는 전년도 값.
 */
export function stdValueYearFor(asOfDate: string): number {
  const y = Number(asOfDate.slice(0, 4));
  const m = Number(asOfDate.slice(5, 7));
  return m >= RULES.stdValueYearSwitchMonth.value ? y : y - 1;
}

/** 지수표 계산 한 번 (건물 전체 또는 위반 항목 하나) */
function computedPerSqm(base: number, year: number, s: StructureKey, u: UsageKey, landPrice: number | null | undefined, builtYear: number | null | undefined, adj: number, label: string, overrides?: IndexOverrides, adjustKeys?: readonly AdjustKey[], landPriceYear?: number | null) {
  const b = stdBreakdown({ base, year, structure: s, usage: u, landPricePerSqm: landPrice, landPriceYear, builtYear, adjustment: adj, adjustKeys, overrides, label });
  const part = (x: StdFactor) => `${x.name} ${x.index}${x.overridden ? "(직접 수정)" : x.key === "structure" || x.key === "location" || x.key === "residual" || x.key === "usage" || (x.key === "adjustment" && adjustKeys?.length) ? `(${x.text})` : ""}`;
  const fs = b.factors.slice(1).filter((x) => x.key !== "adjustment" || x.index !== 1);
  const factors: LineFactor[] = b.factors.map((x) => ({
    name: x.key === "base" ? "건물신축가격기준액" : x.key === "residual" ? "잔가율" : x.key === "adjustment" ? "가감산율" : `${x.name}지수`,
    text: x.key === "base" ? `${x.text} ${won(x.index)}/㎡` : x.text,
    index: x.index, basis: STD_FACTOR_BASIS[x.key], ...(x.overridden ? { overridden: true } : {}),
  }));
  return {
    perSqm: b.perSqm, warnings: b.warnings,
    line: {
      label: `1㎡당 시가표준액 — ${label}`,
      amount: b.perSqm,
      formula: `${base.toLocaleString()} × ${fs.map(part).join(" × ")} (천원 미만 절사)`,
      basis: STD_TABLE_SOURCE,
      factors,
    } as Line,
  };
}

export function stdValuePerSqm(
  i: StdValueInput,
  asOfDate?: string | null,
): { perSqm: number; line: Line; estimated: boolean; valueYear: number | null; warnings: string[] } {
  const warnings: string[] = [];
  const table = RULES.newBuildBasePriceResidentialByYear.value;
  const latestYear = Math.max(...Object.keys(table).map(Number));
  const requiredYear = asOfDate ? stdValueYearFor(asOfDate) : null;
  if (!asOfDate) warnings.push("기준일(신고일)이 없어 최신 연도 시가표준액 기준으로 계산했습니다.");

  if (i.mode === "official") {
    if (requiredYear != null && i.valueYear != null && i.valueYear !== requiredYear)
      warnings.push(`입력한 시가표준액은 ${i.valueYear}년 값이나, 기준일 ${asOfDate}에는 ${requiredYear}년 값이 적용됩니다.`);
    if (requiredYear != null && i.valueYear == null)
      warnings.push(`입력한 시가표준액의 연도를 기록하세요 (기준일 ${asOfDate} → ${requiredYear}년 값 적용).`);
    return {
      perSqm: i.perSqm,
      estimated: false,
      valueYear: i.valueYear ?? null,
      warnings,
      line: {
        label: `1㎡당 시가표준액(공식${i.valueYear ? `, ${i.valueYear}년` : ""})`,
        amount: i.perSqm,
        formula: "과세자료 입력값",
        basis: "지방세법 제4조",
      },
    };
  }

  let year = requiredYear ?? latestYear;
  let base = i.basePrice;
  if (i.mode === "computed") {
    if (base == null) {
      const b = basePriceFor(asOfDate ?? null, USAGES[i.usage].group);
      if (b.note) warnings.push(b.note);
      year = b.year; base = b.base;
    }
    const c = computedPerSqm(base, year, i.structure, i.usage, i.landPricePerSqm, i.builtYear, i.adjustment ?? 1, "건물", i.overrides, i.adjustKeys, i.landPriceYear);
    return { perSqm: c.perSqm, estimated: true, valueYear: i.basePrice == null ? year : null, warnings: [...warnings, ...c.warnings], line: c.line };
  }
  if (base == null) {
    if (table[year] == null) {
      warnings.push(`${year}년 건물신축가격기준액이 아직 등록되지 않아 ${latestYear}년 값으로 계산했습니다.`);
      year = latestYear;
    }
    base = table[year]!;
  }
  const adj = i.adjustment ?? 1;
  const raw = base * i.structureIndex * i.usageIndex * i.locationIndex * i.residualRate * adj;
  // 실무상 ㎡당 금액은 천원 미만 절사 — 시·군·구청 확인 필요
  const perSqm = floorTo(raw, 1000);
  return {
    perSqm,
    estimated: true,
    valueYear: i.basePrice == null ? year : null,
    warnings,
    line: {
      label: `1㎡당 시가표준액(추정${i.basePrice == null ? `, ${year}년 기준액` : ""})`,
      amount: perSqm,
      formula: `${base.toLocaleString()} × 구조 ${i.structureIndex} × 용도 ${i.usageIndex} × 위치 ${i.locationIndex} × 잔가율 ${i.residualRate} × 가감 ${adj} (천원 미만 절사)`,
      basis: `${RULES.newBuildBasePriceResidentialByYear.source}; ${RULES.stdValueYearSwitchMonth.source}`,
      factors: [
        { name: "건물신축가격기준액", text: `${year}년 주거용 ${won(base)}/㎡`, index: base, basis: STD_FACTOR_BASIS.base },
        { name: "구조지수", text: i.notes?.structure ?? "직접 입력·가정값", index: i.structureIndex, basis: STD_FACTOR_BASIS.structure },
        { name: "용도지수", text: i.notes?.usage ?? "직접 입력·가정값", index: i.usageIndex, basis: STD_FACTOR_BASIS.usage },
        { name: "위치지수", text: i.notes?.location ?? "직접 입력·가정값", index: i.locationIndex, basis: STD_FACTOR_BASIS.location },
        { name: "잔가율", text: i.notes?.residual ?? "직접 입력·가정값", index: i.residualRate, basis: STD_FACTOR_BASIS.residual },
        ...(adj !== 1 ? [{ name: "가감산율", text: "직접 입력", index: adj, basis: STD_FACTOR_BASIS.adjustment }] : []),
      ],
    },
  };
}

/* ─────────────────────── 2) 이행강제금 1회분 (건축법 제80조) ─────────────────────── */

export type ViolationKind = ViolationRateKey | "other";

export interface ViolationItem {
  id: string;
  label: string; // 예: "4층 옥상 판넬 증축"
  kind: ViolationKind;
  areaSqm: number;
  /** kind=other: 별표 15에 따른 시가표준액 대비 비율 (≤ 0.1) */
  otherShare?: number;
  /** kind≠other: 조례로 낮춘 비율 (0.6 이상) */
  ordinanceRate?: number;
  /** 이 위반에 대해 이행강제금이 부과된 적이 있는지 (특정건축물법 제9조 제1항 제2호 구분) */
  previouslyPenalized: boolean;
  /** 바닥면적이 새로 생긴 위반인지 (증축·신축 → 원시취득 과세) */
  createsFloorArea: boolean;
  /** 이 항목이 속한 세대의 세대면적 (다세대는 세대별로 60㎡ 감경 판단). 없으면 ctx.areaForSmallTest */
  smallTestArea?: number | null;
  /** 지수표 계산(mode "computed")에서 이 위반 부분의 구조·지은 해 (없으면 건물 값) */
  structure?: StructureKey;
  builtYear?: number | null;
  /** 이 위반 부분의 용도가 건물과 다를 때 (예: 주택 마당의 무허가 창고) — 용도지수·기준액 유형이 바뀜 */
  usage?: UsageKey;
  /** 이 항목만 직접 고친 구조·연도(잔가율) 지수 */
  overrides?: Pick<IndexOverrides, "structure" | "residual">;
  /** 계산 중 채움: 이 항목에 적용한 1㎡당 시가표준액 */
  perSqm?: number;
}

export interface PenaltyContext {
  isResidential: boolean;
  /** 연면적(공동주택은 세대면적) — 60㎡ 이하 감경 판단 */
  areaForSmallTest: number | null;
  /** 조례상 소규모 주거 감경률 (0~0.5). 미입력 시 최대 0.5 가정 */
  smallResidentialReduction?: number;
  /** 제2호(기타 위반) 항목도 단서 감경 대상인지 (대통령령 해당 여부 — 건축사 판단) */
  otherItemsQualifyForReduction?: boolean;
  /** 영리목적·상습 가중률 (0~1). 해당 시 조례값 입력 */
  aggravation?: number;
}

export interface PenaltyItemResult {
  item: ViolationItem;
  roundAmount: number;
  lines: Line[];
}

export function penaltyPerRound(
  perSqm: number,
  items: ViolationItem[],
  ctx: PenaltyContext,
): { items: PenaltyItemResult[]; total: number; warnings: string[] } {
  const warnings: string[] = [];
  const isSmall = (it: ViolationItem) => {
    const a = it.smallTestArea ?? ctx.areaForSmallTest;
    return ctx.isResidential && a != null && a <= RULES.smallResidentialAreaMax.value;
  };
  const small = items.some(isSmall);
  const reduction = Math.min(
    ctx.smallResidentialReduction ?? RULES.smallResidentialMaxReduction.value,
    RULES.smallResidentialMaxReduction.value,
  );
  if (small && ctx.smallResidentialReduction == null)
    warnings.push("소규모 주거 감경률을 조례 확인 없이 최대 50%로 가정했습니다.");
  const aggr = Math.min(Math.max(ctx.aggravation ?? 0, 0), RULES.aggravationMax.value);

  // 별표 15: 용도변경(제1호의2)은 「용도변경을 한 부분」, 무허가 대수선(제1호, 세대·가구 간 경계벽 증설 등)은 범위 한정 문구가 없음 (LEGAL_REVIEW C7)
  if (items.some((it) => it.kind === "other"))
    warnings.push("대수선·용도변경 항목은 넣은 넓이의 시가표준액 10%로 계산했습니다. 세대·가구 간 경계벽 증설 같은 무허가 대수선은 건축물 전체 시가표준액이 기준이라는 법제처 해석이 있어 금액이 훨씬 커질 수 있습니다 — 건축사 확인 필요.");

  const results = items.map((it): PenaltyItemResult => {
    const lines: Line[] = [];
    let amount: number;
    if (it.kind === "other") {
      const share = Math.min(it.otherShare ?? RULES.otherViolationMaxShareOfStdValue.value, RULES.otherViolationMaxShareOfStdValue.value);
      if (it.otherShare == null) warnings.push(`'${it.label}': 별표 15 비율 미입력 — 상한 10%로 계산`);
      amount = (it.perSqm ?? perSqm) * it.areaSqm * share;
      lines.push({
        label: it.label,
        amount,
        formula: `${won(it.perSqm ?? perSqm)} × ${it.areaSqm}㎡ × ${(share * 100).toFixed(1)}%`,
        basis: RULES.otherViolationMaxShareOfStdValue.source,
      });
    } else {
      const statutory = RULES.penaltyRates.value[it.kind];
      let rate = statutory;
      if (it.ordinanceRate != null) {
        rate = Math.min(statutory, Math.max(it.ordinanceRate, RULES.penaltyRateOrdinanceFloor.value));
        if (rate !== it.ordinanceRate) warnings.push(`'${it.label}': 조례 비율은 0.6~법정비율 범위로 보정됨`);
      }
      amount = (it.perSqm ?? perSqm) * RULES.penaltyBaseShareOfStdValue.value * it.areaSqm * rate;
      lines.push({
        label: it.label,
        amount,
        formula: `${won(it.perSqm ?? perSqm)} × 50% × ${it.areaSqm}㎡ × ${(rate * 100).toFixed(0)}%`,
        basis: `${RULES.penaltyBaseShareOfStdValue.source}; ${RULES.penaltyRates.source}`,
      });
    }

    const reductionApplies = isSmall(it) && (it.kind !== "other" || ctx.otherItemsQualifyForReduction === true);
    if (reductionApplies && reduction > 0) {
      const cut = amount * reduction;
      amount -= cut;
      lines.push({ label: "소규모 주거용 감경", amount: -cut, formula: `× (1 − ${(reduction * 100).toFixed(0)}%)`, basis: RULES.smallResidentialAreaMax.source });
    }
    if (aggr > 0) {
      const add = amount * aggr;
      amount += add;
      lines.push({ label: "영리·상습 가중", amount: add, formula: `× (1 + ${(aggr * 100).toFixed(0)}%)`, basis: RULES.aggravationMax.source });
    }
    return { item: it, roundAmount: floorTo(amount, 1), lines };
  });

  return { items: results, total: results.reduce((s, r) => s + r.roundAmount, 0), warnings };
}

/* ─────────────────────── 3) 과태료 (특정건축물법 제9조) ─────────────────────── */

export interface FineInput {
  priorPenaltyCount: number;
  priorPenaltyPaid: number;
  /** 전세사기피해자가 피해주택을 매수한 경우 (제9조 제1항 단서) */
  jeonseVictimPurchase?: boolean;
}

export function specialActFine(penalty: ReturnType<typeof penaltyPerRound>, i: FineInput) {
  const warnings: string[] = [];
  const lines: Line[] = [];
  const m = RULES.fineMultiplier.value;

  let newPart = 0; // 부과 이력 없는 위반 (제1항)
  let oldPart = 0; // 이미 부과된 위반 (제2항)
  for (const r of penalty.items) {
    if (r.item.previouslyPenalized && i.priorPenaltyCount > 0) oldPart += r.roundAmount;
    else newPart += r.roundAmount;
  }
  if (i.priorPenaltyCount === 0 && penalty.items.some((r) => r.item.previouslyPenalized))
    warnings.push("부과 횟수가 0인데 '기부과' 표시된 항목이 있어 신규 위반으로 계산했습니다.");
  // 부과 이력을 넣었는데 어느 항목인지 표시가 없으면 전부 추가 위반(제1항 제2호)으로 계산되어 기납부액이 빠지지 않음
  if (i.priorPenaltyCount > 0 && penalty.items.length > 0 && !penalty.items.some((r) => r.item.previouslyPenalized))
    warnings.push(`이행강제금 부과 이력(${i.priorPenaltyCount}회)을 넣었지만 '기부과'로 표시한 위반 항목이 없어, 모든 항목을 추가 위반으로 보고 이미 낸 금액을 빼지 않았습니다. 이미 부과된 위반 항목에 표시하세요.`);

  // 제1항: 부과 이력 없음(1호) 또는 추가 위반(2호)
  let fine1 = newPart * m;
  if (i.jeonseVictimPurchase && newPart > 0) {
    fine1 = 0;
    warnings.push("전세사기피해주택 매수 — 제9조 제1항 단서로 과태료 제외 (증빙 확인 필요)");
  }
  if (newPart > 0)
    lines.push({
      label: i.priorPenaltyCount === 0 ? "과태료 (부과 이력 없음)" : "과태료 (추가 위반분)",
      amount: fine1,
      formula: `이행강제금 1회분 ${won(newPart)} × ${m}회`,
      basis: `특정건축물법 제9조 제1항 제${i.priorPenaltyCount === 0 ? 1 : 2}호`,
    });

  // 제2항: 5회 미만 부과 이력 → 5회분 − 기납부
  let fine2 = 0;
  if (oldPart > 0) {
    if (i.priorPenaltyCount >= RULES.fineNoneAtPriorCount.value) {
      lines.push({ label: "과태료 (기부과 위반분)", amount: 0, formula: `부과 이력 ${i.priorPenaltyCount}회 ≥ 5회`, basis: RULES.fineNoneAtPriorCount.source });
    } else {
      fine2 = Math.max(0, oldPart * m - i.priorPenaltyPaid);
      lines.push({
        label: "과태료 (기부과 위반분)",
        amount: fine2,
        formula: `${won(oldPart)} × ${m}회 − 기납부 ${won(i.priorPenaltyPaid)}`,
        basis: "특정건축물법 제9조 제2항",
      });
    }
  }
  warnings.push("감경률은 지역 조례 값을 입력하세요 (건축사 검토 B5: 지역 조례 적용).");

  // 건축사 요청: 산정액 − 기납부액 = 예상액 형태로 표시
  const oldAssessed = oldPart > 0 && i.priorPenaltyCount < RULES.fineNoneAtPriorCount.value ? oldPart * m : 0;
  const assessed = fine1 + oldAssessed;
  const deducted = Math.min(i.priorPenaltyPaid, oldAssessed);
  const expected = assessed - deducted;
  const breakdown = { assessed, priorPaidDeducted: deducted, expected };
  lines.push({
    label: "과태료 예상액",
    amount: expected,
    formula: `산정액 ${won(assessed)} − 기납부액 ${won(deducted)} = 예상액 ${won(expected)}`,
    basis: "특정건축물법 제9조",
  });
  return { total: expected, breakdown, lines, warnings };
}

/* ─────────────────────── 4) 취득세 등 ─────────────────────── */

export interface TaxInput {
  /** 실제 공사비 등 사실상 취득가격을 아는 경우 (개인 원시취득은 원칙적으로 이것이 과세표준) */
  actualCost?: number | null;
  /** 농어촌특별세 비과세 (국민주택규모 이하 주택 등 — 세무 확인) */
  ruralTaxExempt?: boolean;
}

export function acquisitionTax(perSqm: number, items: ViolationItem[], i: TaxInput) {
  const warnings: string[] = [];
  const area = items.filter((x) => x.createsFloorArea).reduce((s, x) => s + x.areaSqm, 0);
  if (area === 0) {
    if (items.some((x) => !x.createsFloorArea))
      warnings.push("면적 증가 없는 용도변경·대수선 — 가액 증가 시 간주취득 과세 여부 세무 확인");
    return { base: 0, acquisition: 0, edu: 0, rural: 0, total: 0, lines: [] as Line[], warnings };
  }
  const floorItems = items.filter((x) => x.createsFloorArea);
  const perItem = floorItems.some((x) => x.perSqm != null && x.perSqm !== perSqm);
  const stdBase = floorItems.reduce((s, x) => s + (x.perSqm ?? perSqm) * x.areaSqm, 0);
  const base = i.actualCost != null && i.actualCost > 0 ? i.actualCost : floorTo(stdBase, 1);
  const baseParts = i.actualCost ? "사실상 취득가격"
    : perItem ? floorItems.map((x) => `${won(x.perSqm ?? perSqm)} × ${x.areaSqm}㎡`).join(" + ")
    : `시가표준액 ${won(perSqm)} × ${area.toFixed(2)}㎡`;
  if (!i.actualCost) warnings.push("과세표준을 시가표준액으로 가정 — 개인 원시취득은 사실상 취득가격 확인 시 그 금액 적용");
  warnings.push("무허가 증축의 취득일(사실상 사용일)이 과거이면 신고불성실·납부지연 가산세가 붙을 수 있음 — 세무 확인");

  if (base <= RULES.acquisitionTaxExemptThreshold.value) {
    return {
      base, acquisition: 0, edu: 0, rural: 0, total: 0, warnings,
      lines: [{ label: "취득세 면세점", amount: 0, formula: `과세표준 ${won(base)} (= ${baseParts}) ≤ 50만원`, basis: RULES.acquisitionTaxExemptThreshold.source }],
    };
  }
  const acquisition = floorTo(base * RULES.acquisitionTaxRateOriginal.value, 10);
  const edu = floorTo(base * RULES.localEduTaxRate.value, 10);
  const rural = i.ruralTaxExempt ? 0 : floorTo(base * RULES.ruralSpecialTaxRate.value, 10);
  const lines: Line[] = [
    { label: "취득세", amount: acquisition, formula: `과세표준 ${won(base)} (= ${baseParts}) × 2.8%`, basis: `${RULES.acquisitionTaxRateOriginal.source}; 과세표준: 지방세법 제10조의4 (원시취득의 과세표준)` },
    { label: "지방교육세", amount: edu, formula: `과세표준 ${won(base)} × 0.16%`, basis: RULES.localEduTaxRate.source },
    { label: "농어촌특별세", amount: rural, formula: i.ruralTaxExempt ? "비과세" : `과세표준 ${won(base)} × 0.2%`, basis: RULES.ruralSpecialTaxRate.source },
  ];
  return { base, acquisition, edu, rural, total: acquisition + edu + rural, lines, warnings };
}

/* ─────────────────────── 5) 부설주차장 (제7조) ─────────────────────── */

export interface ParkingInput {
  unitIncreasingMajorRepair: boolean; // 세대·가구·호수 증가 대수선
  neighborhoodFacilityHousing: boolean; // 제3조 제1항 제3호
  jeonseVictimPurchase?: boolean; // 제7조 제2항
  requiredSlots?: number;
  /** 지자체 주차장 설치비용(대당) — 조례 값 입력 */
  costPerSlot?: number | null;
  /** 지자체 조례로 완화·면제 (제7조 제3항) */
  ordinanceWaiver?: boolean;
}

export function parkingObligation(i: ParkingInput) {
  const triggered = i.unitIncreasingMajorRepair || i.neighborhoodFacilityHousing;
  const obligated = triggered && !i.jeonseVictimPurchase && !i.ordinanceWaiver;
  const slots = obligated ? i.requiredSlots ?? 0 : 0;
  const cost = obligated && i.costPerSlot ? slots * i.costPerSlot : 0;
  const reason = !triggered
    ? "추가 설치 의무 없음 (제7조 제1항 본문)"
    : i.jeonseVictimPurchase
      ? "전세사기피해주택 매수 — 의무 없음 (제7조 제2항)"
      : i.ordinanceWaiver
        ? "조례에 따른 완화·면제 (제7조 제3항)"
        : "설치 또는 설치비용 납부 대상 (제7조 제1항 단서)";
  const warnings = obligated && !i.costPerSlot ? ["대당 설치비용(지자체 조례) 미입력 — 금액 미산정"] : [];
  return {
    obligated,
    slots,
    cost,
    lines: [{ label: "부설주차장", amount: cost, formula: obligated ? `${slots}대 × ${won(i.costPerSlot ?? 0)}` : "해당 없음", basis: reason }] as Line[],
    warnings,
  };
}

/* ─────────────────────── 6) 통합 산출 ─────────────────────── */

export interface CaseEstimateInput {
  /** 기준일 YYYY-MM-DD — 과태료 부과 시점(보통 신고일). 시가표준액 연도를 정함 */
  asOfDate?: string | null;
  stdValue: StdValueInput;
  items: ViolationItem[];
  penalty: PenaltyContext;
  fine: FineInput;
  tax: TaxInput;
  parking: ParkingInput;
  /** 체납 이행강제금 (제6조 제1항 제4호 — 완납 필요) */
  unpaidPenalties?: number;
}

export function estimateCase(i: CaseEstimateInput) {
  const sv = stdValuePerSqm(i.stdValue, i.asOfDate);
  // 지수표 계산: 위반 항목마다 자기 구조·지은 해로 ㎡당 시가표준액 (증축연도를 신축연도로 — 훈령 제20조 제3항)
  let items = i.items;
  const itemStd: { id: string; label: string; perSqm: number; line: Line }[] = [];
  if (i.stdValue.mode === "computed") {
    const v = i.stdValue;
    items = i.items.map((it) => {
      const own = it.overrides && (it.overrides.structure != null || it.overrides.residual != null);
      if (!it.structure && it.builtYear == null && !it.usage && !own) return { ...it, perSqm: sv.perSqm };
      // 항목의 구조·연도가 건물과 다르면 건물의 구조·연도 직접 수정값은 쓰지 않음 (용도·위치는 공통)
      const bo = v.overrides ?? {};
      const ov: IndexOverrides = {
        usage: it.usage && it.usage !== v.usage ? undefined : bo.usage, location: bo.location,
        structure: it.overrides?.structure ?? (it.structure ? undefined : bo.structure),
        residual: it.overrides?.residual ?? (it.structure || it.builtYear != null ? undefined : bo.residual),
      };
      // 용도가 다른 항목은 건물의 기준액(직접 입력)을 쓰지 않고 그 유형의 기준액으로
      const ownUsage = it.usage && it.usage !== v.usage;
      // 건물의 가감(예: 단독주택 면적 감산)은 다른 용도의 부분(창고 등)에는 적용하지 않음
      const one = stdValuePerSqm({ ...v, ...(ownUsage ? { basePrice: undefined, adjustment: undefined, adjustKeys: undefined } : {}), structure: it.structure ?? v.structure, usage: it.usage ?? v.usage, builtYear: it.builtYear ?? v.builtYear, overrides: ov }, i.asOfDate);
      const line = { ...one.line, label: `1㎡당 시가표준액 — ${it.label}` };
      itemStd.push({ id: it.id, label: it.label, perSqm: one.perSqm, line });
      sv.warnings.push(...one.warnings.filter((w) => !sv.warnings.includes(w)).map((w) => w.replace("건물:", `${it.label}:`)));
      return { ...it, perSqm: one.perSqm };
    });
  }
  const penalty = penaltyPerRound(sv.perSqm, items, i.penalty);
  const fine = specialActFine(penalty, i.fine);
  const tax = acquisitionTax(sv.perSqm, items, i.tax);
  const parking = parkingObligation(i.parking);
  const unpaid = Math.max(0, i.unpaidPenalties ?? 0);

  const total = fine.total + tax.total + parking.cost + unpaid;
  const warnings = [
    ...(sv.estimated ? ["시가표준액이 추정치입니다 — 공식 과세자료로 대체하세요."] : []),
    ...sv.warnings,
    ...penalty.warnings,
    ...fine.warnings,
    ...tax.warnings,
    ...parking.warnings,
  ];
  return {
    rulesVersion: RULES_VERSION,
    isEstimate: true as const,
    asOfDate: i.asOfDate ?? null,
    stdValue: { perSqm: sv.perSqm, estimated: sv.estimated, valueYear: sv.valueYear, line: sv.line, items: itemStd },
    penaltyPerRound: penalty,
    fine,
    tax,
    parking,
    unpaidPenalties: unpaid,
    total,
    warnings: [...new Set(warnings)],
  };
}

export type CaseEstimate = ReturnType<typeof estimateCase>;
