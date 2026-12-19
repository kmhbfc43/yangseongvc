import { josa } from "@/josa";
/**
 * 1분 자가진단 (쉬운 모드).
 * 소유자가 알 만한 질문(위반 종류, 건물 종류, 완공 시기, 대략 크기, 이행강제금 낸 횟수)만 받아
 * 기존 엔진(checkEligibility, estimateCase)에 대표값을 넣어 판단하고, 금액은 '범위'로 돌려줍니다.
 * 상세 계산기와 같은 규칙을 쓰므로 두 화면의 결론이 어긋나지 않습니다.
 */
import { residualRate, STRUCTURES, USAGES, usageFromRegister, type StructureKey } from "./stdValueTables";
import { checkEligibility, type BuildingType, type EligibilityInput } from "./eligibility";
import { basePriceFor, estimateCase, penaltyPerRound, stdValuePerSqm, type CaseEstimate, type CaseEstimateInput, type ViolationItem } from "./fees";

export type EasyViolation = "rooftop" | "balcony" | "piloti" | "whole_building" | "split_units" | "ngs_housing" | "unknown";
/** farm_house = 농어가주택: 면적 기준은 단독주택과 같고, 시가표준액 용도지수만 전업농어가주택(별표 5 Ⅰ-5, 0.87) */
export type EasyBuilding = "villa" | "detached" | "farm_house" | "multi_household" | "ngs_building" | "unknown";
/** 단독주택 면적 기준(165㎡, 조례로 330㎡)을 따르는 건물 */
export const isDetached = (b: EasyBuilding) => b === "detached" || b === "farm_house";
export type YNU = "yes" | "no" | "unknown";
/** 건물 종류에 따라 뜻이 다름: villa=우리 세대 전용면적, detached·multi_household=건물 연면적 */
export type EasySize = "s60" | "s85" | "s165" | "s330" | "s660" | "over" | "unknown";
/** a165·a330 은 건물 전체·별채를 허가 없이 지은 경우에만 보여 줌 */
export type EasyArea = "a10" | "a20" | "a33" | "a66" | "a100" | "a165" | "a330" | "unknown";
export type EasyPaid = "never" | "1" | "2" | "3" | "4" | "5plus" | "unknown";
/** 늘린 부분(옥탑·확장·별채)을 무엇으로 지었는지 — 시가표준액 구조지수가 달라짐 */
export type EasyPartStruct = "same" | "unknown" | StructureKey;
/** 늘린 부분의 구조 (건물과 같거나 모르면 null = 건물 구조로 계산) */
export const partStructureKey = (p: EasyPartStruct | undefined): StructureKey | null =>
  p && p !== "same" && p !== "unknown" && p in STRUCTURES ? p : null;

/**
 * 늘린 부분을 언제 지었는지 — 경과연수별 잔가율이 달라짐 (판넬·경량철골·블록은 10년이면 10%까지 내려감).
 * 2026-12-19: 예전에는 묻지 않고 2023년(가장 높게)으로만 계산해 오래된 증축의 금액이 몇 배로 나왔음.
 */
export type EasyBuilt = "recent" | "mid" | "old" | "unknown";
/** 지은 해 구간 [가장 이른 해, 가장 늦은 해] — 낮은 쪽은 이른 해, 높은 쪽은 늦은 해로 계산. 모르면 가장 넓게 */
export const BUILT_RANGE: Record<EasyBuilt, [number, number]> = { recent: [2021, 2023], mid: [2016, 2020], old: [2000, 2015], unknown: [2000, 2023] };
/** 구조를 모를 때 범위의 낮은 쪽에 쓰는 구조 (옥탑·창고 증축에 가장 흔한 샌드위치 판넬) */
export const LOW_SIDE_STRUCTURE: StructureKey = "panel";

export interface EasyAnswers {
  violations: EasyViolation[];
  building: EasyBuilding;
  completed: YNU;
  size: EasySize;
  /** 건물 연면적의 절반 이상을 집으로 쓰는지 (근생 건물·근생→주택일 때만 묻습니다) */
  residentialHalf: YNU;
  area: EasyArea;
  /** 늘린 부분의 구조 (바닥면적이 늘어나는 위반일 때만 묻습니다). 예전에 저장된 답에는 없음 */
  partStructure?: EasyPartStruct;
  /** 늘린 부분을 지은 때 (바닥면적이 늘어나는 위반일 때만 묻습니다). 예전에 저장된 답에는 없음 = 모름 */
  partBuilt?: EasyBuilt;
  paid: EasyPaid;
  /** 주소로 불러온 건축물대장 주용도가 이번 특별법 대상이 아닌 공동주택일 때 (아파트·연립주택) */
  registeredAs?: "apartment" | "row_house" | null;
  /** 주소로 불러온 건축물대장 주용도·연면적 — 고른 답과 다르면 확인 필요로 안내 */
  register?: { mainPurpose: string | null; floorArea: number | null } | null;
  /** 주소로 불러온 건물 구조·㎡당 개별공시지가 — 있으면 시가표준액을 지수표로 계산 */
  /** builtYear = 건물 사용승인 연도 (넓이가 안 늘어나는 위반은 건물의 경과연수로 계산) */
  std?: { structure: StructureKey | null; landPricePerSqm: number | null; builtYear?: number | null } | null;
}

export const VIOLATION_LABEL: Record<EasyViolation, string> = {
  rooftop: "옥상·옥탑에 방이나 창고를 지음",
  balcony: "베란다·발코니를 넓히거나 막아 방으로 씀",
  piloti: "1층 필로티(주차장)를 막아 방·창고로 씀",
  whole_building: "건물 전체나 별채를 허가 없이 지음",
  split_units: "방을 나눠 세대(호수)를 늘림",
  ngs_housing: "상가(근린생활시설)로 허가받은 곳에 사람이 삶",
  unknown: "잘 모르겠음",
};

/** 위반 넓이 구간 [하한, 상한] ㎡ */
export const AREA_RANGE: Record<Exclude<EasyArea, "unknown">, [number, number]> = {
  a10: [3, 10], a20: [10, 20], a33: [20, 33], a66: [33, 66], a100: [66, 100], a165: [100, 165], a330: [165, 330],
};

/** 판단에 넣는 대표값 (구간 안쪽 값) */
const SIZE_REP: Record<EasyBuilding, Partial<Record<EasySize, number>>> = {
  villa: { s60: 55, s85: 80, over: 90 },
  detached: { s165: 120, s330: 250, over: 400 },
  farm_house: { s165: 120, s330: 250, over: 400 },
  multi_household: { s660: 400, over: 700 },
  ngs_building: { s660: 400, over: 700 },
  unknown: {},
};

export type EasyVerdict = "likely" | "check" | "unlikely";
export interface EasyReason { tone: "ok" | "check" | "no"; text: string }
export interface EasyRange { low: number; high: number }
export interface EasyResult {
  verdict: EasyVerdict;
  /** 과태료가 0원이 되는 경우의 안내 (이미 낸 이행강제금이 5회분 이상) */
  fineZero: "all" | "low" | null;
  /** 건축물대장(주용도·연면적)이 고른 답과 맞지 않음 */
  registerConflict: boolean;
  reasons: EasyReason[];
  /** 과태료 + 취득세 등 법정 비용 범위. 넓이를 모르면 null */
  cost: { total: EasyRange; fine: EasyRange; tax: EasyRange } | null;
  notes: string[];
  documents: string[];
  /** 산정식 화면용: 범위를 만든 가정 (넓이 구간·가운데 값, 이미 낸 횟수, 늘린 부분 구조) */
  basis: {
    area: { low: number; high: number; mid: number }; floor: boolean; paid: number | null; structure: StructureKey | null; fromAddress: boolean;
    /** 늘린 부분을 지은 해: 낮은 쪽·높은 쪽 계산에 쓴 연도 (넓이가 안 늘어나는 위반은 null) */
    built: { low: number; high: number; known: boolean } | null;
    /** 구조를 몰라 낮은 쪽을 샌드위치 판넬로 계산했는지 */
    lowAsPanel: boolean;
  } | null;
  /** 상담 신청 때 건축사에게 넘길 엔진 입력 (중간값)과 그 계산 결과 (산정식 표시용) */
  engine: { eligibility: EligibilityInput; estimate: CaseEstimateInput | null; result: CaseEstimate | null };
}

export const createsFloor = (v: EasyViolation) => v === "rooftop" || v === "balcony" || v === "piloti" || v === "whole_building";

/**
 * 바닥면적이 생긴 위반의 이행강제금 비율 (건축법 시행령 제115조의3):
 * 허가가 필요했으면 100%(unpermitted), 신고만 하면 됐으면 70%(unreported).
 * 쉬운 모드에서는 어느 쪽인지 알 수 없으므로 범위의 낮은 쪽 70%, 높은 쪽 100% (2026-12-16 결정).
 */
export type FloorRate = "unreported" | "unpermitted";
const isNgs = (a: EasyAnswers) => a.building === "ngs_building" || a.violations.includes("ngs_housing");
const BUILDING_NAME: Record<EasyBuilding, string> = { villa: "다세대주택(빌라)", detached: "단독주택", farm_house: "농어가주택", multi_household: "다가구주택", ngs_building: "상가주택", unknown: "건물" };

function engineBuildingType(b: EasyBuilding): BuildingType {
  // 근생 건물은 주택 유형이 정해지지 않았으므로 면적 기준이 가장 넓은 다가구로 판단 (건축사가 확정)
  return b === "villa" ? "multi_unit" : isDetached(b) ? "detached" : "multi_household";
}

export function eligibilityFromEasy(a: EasyAnswers): EligibilityInput {
  const type = engineBuildingType(a.building);
  const rep = SIZE_REP[a.building]?.[a.size];
  const total = type === "multi_unit" ? 300 : rep ?? 100;
  const resiShare = isNgs(a) ? (a.residentialHalf === "no" ? 0.4 : 1) : 1;
  return {
    buildingType: type,
    completedByCutoff: a.completed,
    totalFloorArea: total,
    residentialFloorArea: Math.round(total * resiShare),
    ...(type === "multi_unit" && rep != null ? { unitExclusiveAreas: [{ unit: "우리 세대", area: rep }] } : {}),
    ...(isNgs(a) ? { neighborhoodFacilityUsedAsHousing: true, usedAsHousingSinceCutoff: a.completed } : {}),
    // 대지 권리·도로·제외 구역은 쉬운 모드에서 묻지 않음 → 결과 안내문으로 남김
    landRight: "owned",
  };
}

/** 농어가주택으로 계산할지: 직접 골랐거나, 건축물대장 주용도가 농가주택·농어가주택 */
const farmHouse = (a: EasyAnswers) => a.building === "farm_house" || (a.building !== "ngs_building" && usageFromRegister(a.register?.mainPurpose) === "farm_house");

/** 구조를 모르는지 (「건물과 같음」은 건물 구조라고 답한 것이므로 아는 것으로 봄) */
const structUnknown = (a: EasyAnswers) => !partStructureKey(a.partStructure) && a.partStructure !== "same";
/** 그 쪽(낮은·높은) 계산에 쓰는 늘린 부분 구조. null = 건물 구조 */
const partFor = (a: EasyAnswers, low: boolean): StructureKey | null =>
  partStructureKey(a.partStructure) ?? (low && structUnknown(a) ? LOW_SIDE_STRUCTURE : null);
/** 그 쪽 계산에 쓰는 늘린 부분의 지은 해 */
const builtFor = (a: EasyAnswers, low: boolean): number => BUILT_RANGE[a.partBuilt ?? "unknown"][low ? 0 : 1];

function items(a: EasyAnswers, area: number, smallTest: number | null, paidRounds: number, rate: FloorRate, low: boolean): ViolationItem[] {
  const penalized = paidRounds > 0;
  const anyFloor = a.violations.some(createsFloor);
  const part = partFor(a, low);
  if (anyFloor)
    return [{ id: "e1", label: a.violations.includes("whole_building") ? "허가 없이 지은 건물" : "증축 부분", kind: rate, areaSqm: area, previouslyPenalized: penalized, createsFloorArea: true, smallTestArea: smallTest,
      // 지수표 계산(주소 있음): 늘린 부분 자기 구조·지은 해로 (증축연도를 신축연도로 — 훈령 제20조 제3항)
      ...(a.std?.landPricePerSqm ? { ...(part ? { structure: part } : {}), builtYear: builtFor(a, low) } : {}) }];
  // 방 쪼개기·용도변경만: 바닥면적 증가 없음, 건축법 제80조 제1항 제2호 (상한 10%로 계산)
  return [{ id: "e1", label: "대수선·용도변경 부분", kind: "other", areaSqm: area, previouslyPenalized: penalized, createsFloorArea: false, smallTestArea: smallTest }];
}

/**
 * low = 범위의 낮은 쪽 계산: 지은 해 구간의 가장 이른 해, 구조를 모르면 샌드위치 판넬.
 * 높은 쪽·가운데(건축사에게 넘기는 값)는 구간의 가장 늦은 해, 구조를 모르면 건물 구조.
 */
function estimateFor(a: EasyAnswers, area: number, small: boolean, paidRounds: number, asOfDate: string | null, rate: FloorRate, low: boolean) {
  const floor = a.violations.some(createsFloor);
  const year = builtFor(a, low);
  const base: Omit<CaseEstimateInput, "fine"> = {
    asOfDate,
    // 주소로 공시지가를 불러왔으면 지수표로. 넓이가 안 늘어나는 위반(방 쪼개기·용도변경)은 건물 자체의 사용승인 연도로,
    // 아니면 상세 계산기의 기본값과 같은 추정 (구조·용도·위치 지수 1, 잔가율은 늘린 부분이면 지은 해로·아니면 0.8)
    stdValue: a.std?.landPricePerSqm
      ? { mode: "computed", structure: a.std.structure ?? "rc", usage: a.building === "ngs_building" ? "commercial" : farmHouse(a) ? "farm_house" : "housing", landPricePerSqm: a.std.landPricePerSqm,
          builtYear: !floor && a.std.builtYear ? a.std.builtYear : year }
      : (() => {
          const k = floor ? partFor(a, low) : null;
          // 늘린 부분은 그 해의 잔가율로 (모르면 높은 쪽 2023년 — 「모름」 범위가 어떤 답의 범위든 포함하도록).
          // 넓이가 안 늘어나는 위반은 건물 지은 해를 모르므로 기본값 0.8 (LEGAL_REVIEW D5)
          const useYear = floor;
          const age = Math.max(0, basePriceFor(asOfDate).year - year);
          const st = STRUCTURES[k ?? "rc"];
          // 농어가주택을 고르면 주소가 없어도 용도지수 0.87 (그 밖에는 기본값 1.00 — LEGAL_REVIEW D5)
          const farm = farmHouse(a);
          return { mode: "estimated" as const, structureIndex: k ? STRUCTURES[k].index : 1, usageIndex: farm ? USAGES.farm_house.index : 1, locationIndex: 1, residualRate: useYear ? residualRate(k ?? "rc", age) : 0.8,
            notes: {
              structure: k ? `${STRUCTURES[k].label} (늘린 부분, ${partStructureKey(a.partStructure) ? "고르신 답" : "구조를 몰라 낮은 쪽은 판넬로 가정"})` : "건물 구조 모름 — 철근콘크리트조 기준 1.00으로 가정",
              usage: farm ? "전업농어가주택 (고르신 답)" : "주소를 고르지 않아 1.00으로 가정 (주택은 0.91)",
              location: "주소를 고르지 않아 1.00으로 가정 (개별공시지가로 정해짐)",
              residual: useYear ? `${year}년에 지은 것으로 봄 · ${age}년 경과 (${st.label} 내용연수 ${st.life}년)` : "지은 해 모름 — 0.8로 가정",
            } };
        })(),
    items: items(a, area, small ? 55 : null, paidRounds, rate, low),
    penalty: { isResidential: true, areaForSmallTest: small ? 55 : null, otherItemsQualifyForReduction: false },
    tax: {},
    parking: { unitIncreasingMajorRepair: a.violations.includes("split_units"), neighborhoodFacilityHousing: isNgs(a) },
  };
  // 이미 낸 이행강제금 = 낸 횟수 × 1회분 으로 가정 (같은 위반에 같은 금액이 부과됐다고 봄)
  const perSqm = stdValuePerSqm(base.stdValue, asOfDate).perSqm;
  const round = penaltyPerRound(perSqm, base.items, base.penalty).total;
  const input: CaseEstimateInput = {
    ...base,
    fine: { priorPenaltyCount: paidRounds, priorPenaltyPaid: Math.round(round * Math.min(paidRounds, 5)) },
  };
  return { input, est: estimateCase(input) };
}

const SIZE_TEXT: Record<EasySize, string> = { s60: "60㎡ 이하", s85: "85㎡ 이하", s165: "165㎡ 이하", s330: "165㎡ 넘고 330㎡ 이하", s660: "660㎡ 이하", over: "기준 넘음", unknown: "모름" };
const PAID: Record<Exclude<EasyPaid, "unknown">, number> = { never: 0, "1": 1, "2": 2, "3": 3, "4": 4, "5plus": 5 };

export function easyCheck(a: EasyAnswers, asOfDate: string | null = null): EasyResult {
  const elig = eligibilityFromEasy(a);
  const res = checkEligibility(elig);
  const reasons: EasyReason[] = [];
  const notes: string[] = [];
  let verdict: EasyVerdict = res.verdict === "eligible" ? "likely" : res.verdict === "ineligible" ? "unlikely" : "check";
  const code = (c: string) => res.findings.find((f) => f.code === c);

  // 아파트·연립주택은 이번 특별법 대상이 아님 (공동주택 중 다세대주택만, 제3조 제1항 제1호)
  if (a.registeredAs) {
    const name = a.registeredAs === "apartment" ? "아파트" : "연립주택";
    reasons.push({ tone: "no", text: `건축물대장에 「${name}」로 되어 있습니다. 이번 특별법은 단독·다가구·다세대주택과 집으로 쓰는 근린생활시설만 대상이고, ${name}는 대상이 아닙니다.` });
    verdict = "unlikely";
  }

  // 완공 시점
  if (code("cutoff")?.verdict === "ineligible") reasons.push({ tone: "no", text: "2024년 이후에 짓거나 고친 부분은 이번 특별법 대상이 아닙니다." });
  else if (a.completed === "unknown") reasons.push({ tone: "check", text: "2023년 12월 31일 이전에 지금 모습이었는지 확인이 필요합니다. 항공사진·로드뷰 촬영일로 확인할 수 있습니다." });
  else reasons.push({ tone: "ok", text: "2023년 말 이전에 지금 모습이었으므로 시기 기준은 맞습니다." });

  const toCheck = () => { if (verdict === "likely") verdict = "check"; };

  // 건물 종류·크기 — 고른 건물 종류의 이름과 기준으로 안내
  if (a.building === "unknown") {
    toCheck();
    reasons.push({ tone: "check", text: "건물 종류에 따라 면적 기준이 다릅니다. 건축물대장으로 확인해 드립니다." });
  } else if (a.building === "villa") {
    if (a.size === "over") reasons.push({ tone: "no", text: "다세대주택(빌라)은 위반 부분을 포함한 세대 전용면적이 85㎡ 이하여야 합니다. 넘는 세대는 대상이 아닙니다." });
    else if (a.size === "unknown") { toCheck(); reasons.push({ tone: "check", text: "다세대주택(빌라)은 세대 전용면적 85㎡(약 25평) 이하가 대상입니다. 면적 확인이 필요합니다." }); }
    else reasons.push({ tone: "ok", text: "다세대주택(빌라) 세대 전용면적 85㎡ 이하 기준에 맞습니다." });
  } else if (isDetached(a.building)) {
    const dn = BUILDING_NAME[a.building];
    if (a.size === "over") reasons.push({ tone: "no", text: `${dn}은 연면적 165㎡(조례로 최대 330㎡) 이하가 대상입니다.` });
    else if (a.size === "s330") reasons.push({ tone: "check", text: `165㎡를 넘는 ${dn}은 지자체 조례가 기준을 넓혔는지(최대 330㎡) 확인이 필요합니다.` });
    else if (a.size === "unknown") { toCheck(); reasons.push({ tone: "check", text: `${dn}은 연면적 165㎡(약 50평) 이하가 기본 기준입니다. 면적 확인이 필요합니다.` }); }
    else reasons.push({ tone: "ok", text: `${dn} 연면적 165㎡ 이하 기준에 맞습니다.` });
  } else if (a.building === "multi_household") {
    if (a.size === "over") reasons.push({ tone: "no", text: "다가구주택은 연면적 660㎡(약 200평) 이하가 대상입니다." });
    else if (a.size === "unknown") { toCheck(); reasons.push({ tone: "check", text: "다가구주택은 연면적 660㎡(약 200평) 이하가 대상입니다. 면적 확인이 필요합니다." }); }
    else reasons.push({ tone: "ok", text: "다가구주택 연면적 660㎡ 이하 기준에 맞습니다." });
  } else {
    if (a.size === "over") reasons.push({ tone: "no", text: "상가주택은 집으로 쓰는 형태에 따라 면적 기준이 다르고, 가장 넓은 기준도 연면적 660㎡(약 200평) 이하입니다." });
    else if (a.size === "unknown") { toCheck(); reasons.push({ tone: "check", text: "상가주택은 연면적 660㎡(약 200평) 이하인지 확인이 필요합니다." }); }
    else reasons.push({ tone: "ok", text: "연면적 660㎡ 이하로 상가주택의 가장 넓은 면적 기준에는 맞습니다. 집으로 쓰는 형태에 따른 정확한 기준은 건축사가 확인합니다." });
  }

  // 건축물대장과 고른 답이 다른 경우 (다른 건물을 골랐거나 답을 잘못 고른 경우)
  let registerConflict = false;
  const reg = a.register;
  if (reg && !a.registeredAs) {
    if (reg.mainPurpose && !/주택|근린생활/.test(reg.mainPurpose)) {
      registerConflict = true; toCheck();
      reasons.push({ tone: "check", text: `건축물대장 주용도가 「${reg.mainPurpose}」입니다. 이번 특별법은 주택과 집으로 쓰는 근린생활시설만 대상이라 대상이 아닐 수 있습니다. 주소를 맞게 골랐는지 확인해 주세요.` });
    }
    const cap = isDetached(a.building) ? [165, 330] : a.building === "multi_household" || a.building === "ngs_building" ? [660] : null;
    if (cap && reg.floorArea != null && reg.floorArea > 0 && a.size !== "unknown") {
      const regSize: EasySize = reg.floorArea <= cap[0]! ? (isDetached(a.building) ? "s165" : "s660") : cap[1] && reg.floorArea <= cap[1] ? "s330" : "over";
      const rank: Partial<Record<EasySize, number>> = { s165: 0, s330: 1, s660: 0, over: 2 };
      if ((rank[regSize] ?? 0) > (rank[a.size] ?? 0)) {
        registerConflict = true; toCheck();
        const fmt = reg.floorArea.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
        const limit = regSize === "s330"
          ? "단독주택 기본 기준 165㎡를 넘어, 조례로 기준을 넓힌 지역(최대 330㎡)에서만 대상이 됩니다"
          : `${BUILDING_NAME[a.building]} 면적 기준(최대 ${cap[cap.length - 1]}㎡)을 넘어 대상이 아닐 수 있습니다`;
        // 고른 넓이로 '기준에 맞습니다'라고 한 줄은 대장과 어긋나므로 뺌
        for (let k = reasons.length - 1; k >= 0; k--) if (reasons[k]!.tone === "ok" && /기준에 맞습니다|기준에는 맞습니다/.test(reasons[k]!.text)) reasons.splice(k, 1);
        reasons.push({ tone: "check", text: `건축물대장의 연면적은 ${fmt}㎡인데 ${josa(`「${SIZE_TEXT[a.size]}」`, "을/를")} 고르셨습니다. 대장 면적이 맞다면 ${limit}.` });
      }
    }
  }

  // 근생 → 주택
  if (isNgs(a)) {
    if (a.residentialHalf === "no") reasons.push({ tone: "no", text: "건물 연면적의 절반 이상을 집으로 써야 대상입니다." });
    else if (a.residentialHalf === "unknown") { toCheck(); reasons.push({ tone: "check", text: "건물의 절반 이상을 집으로 쓰는지 확인이 필요합니다." }); }
    else reasons.push({ tone: "ok", text: "상가로 허가받은 부분도 2023년 이전부터 집으로 썼다면 대상이 될 수 있습니다." });
    notes.push("상가를 집으로 쓰는 경우 피난·방화·소방 기준을 맞춰야 하고, 주차장 설치(또는 설치비 납부) 대상이 될 수 있습니다.");
  }
  // 주택으로 등록된 건물인데 '상가에 사람이 삶'을 고른 경우: 상가 부분이 따로 있는지 대장으로 확인해야 함
  if (a.violations.includes("ngs_housing") && a.building !== "ngs_building" && a.building !== "unknown") {
    toCheck();
    reasons.push({ tone: "check", text: `${BUILDING_NAME[a.building]}으로 고르셨는데, 상가(근린생활시설)를 집으로 쓴다고 하셨습니다. 건물 일부가 상가로 등록되어 있는지 건축물대장으로 확인해야 합니다.` });
  }
  if (a.violations.includes("split_units"))
    notes.push("방을 나눠 세대를 늘린 경우의 과태료는 나눈 부분의 넓이로 계산했습니다. 관할 구청이 건물 전체를 기준으로 계산하면 금액이 훨씬 커질 수 있어, 건축사가 반드시 확인합니다.");
  if (a.violations.includes("split_units") && !isNgs(a))
    notes.push("방을 나눠 세대를 늘린 경우 주차장 설치(또는 설치비 납부) 대상이 될 수 있습니다. 지자체 조례로 완화되기도 합니다.");
  const known = a.violations.filter((v) => v !== "unknown");
  if (known.length === 0) {
    reasons.push({ tone: "check", text: "어떤 부분이 위반인지는 건축물대장과 현장을 보고 건축사가 확인합니다." });
    toCheck();
  } else if (a.violations.includes("unknown")) {
    notes.push("고르신 것 말고 다른 위반이 더 있는지는 건축사가 현장에서 확인합니다. 금액은 고르신 부분만으로 계산했습니다.");
  }

  if (a.building === "farm_house")
    notes.push("농어가주택(시가표준액 용도지수 0.87)은 농업·어업을 전업으로 하는 집만 해당합니다. 겸업이거나 농어가가 아니면 일반 주택(0.91)으로 계산되어 금액이 조금 올라갑니다.");
  if (a.violations.includes("whole_building")) {
    reasons.push({ tone: "ok", text: "허가 없이 지은 건물 전체도 이번 특별법 대상이 될 수 있습니다. 건물 전체 넓이에 과태료와 취득세가 붙습니다." });
    notes.push("건축물대장이 없는 건물은 2023년 말 이전에 지었다는 자료(항공사진 등)와 땅을 쓸 권리(소유 또는 토지 사용 승낙)가 특히 중요합니다.");
  }
  notes.push("개발제한구역·정비구역 같은 제외 구역, 대지 권리, 건물 앞 도로는 상담 때 건축사가 확인합니다.");
  if (a.paid === "unknown") notes.push("이미 낸 이행강제금은 과태료에서 빠집니다. 고지서나 납부 영수증을 찾아 두세요.");

  // 금액 범위
  let cost: EasyResult["cost"] = null;
  let estimateMid: CaseEstimateInput | null = null;
  let estimateOut: CaseEstimate | null = null;
  let basis: EasyResult["basis"] = null;
  let fineZero: EasyResult["fineZero"] = null;
  // 대상이 아니면 이 특별법의 과태료 계산은 의미가 없음 (결과 화면에서 다른 안내)
  if (verdict !== "unlikely" && a.area !== "unknown" && known.length > 0) {
    const [lo, hi] = AREA_RANGE[a.area];
    const smallKnown = a.building === "villa" && a.size === "s60";
    const smallPossible = a.building === "villa" && (a.size === "s60" || a.size === "unknown");
    const paidLo = a.paid === "unknown" ? 5 : PAID[a.paid];
    const paidHi = a.paid === "unknown" ? 0 : PAID[a.paid];
    // 낮은 쪽: 좁은 넓이·신고 대상(70%)·감경 가능 / 높은 쪽: 넓은 넓이·허가 대상(100%)
    // 낮은 쪽은 지은 해 구간의 가장 이른 해·(구조를 모르면) 판넬, 높은 쪽은 가장 늦은 해·건물 구조
    const low = estimateFor(a, lo, smallPossible, paidLo, asOfDate, "unreported", true).est;
    const high = estimateFor(a, hi, smallKnown, paidHi, asOfDate, "unpermitted", false).est;
    // 건축사에게 넘기는 값은 보수적으로 허가 대상(100%) — 현장에서 확정
    const mid = estimateFor(a, Math.round((lo + hi) / 2), smallKnown, a.paid === "unknown" ? 0 : PAID[a.paid], asOfDate, "unpermitted", false);
    estimateMid = mid.input;
    estimateOut = mid.est;
    basis = {
      area: { low: lo, high: hi, mid: Math.round((lo + hi) / 2) },
      floor: a.violations.some(createsFloor),
      paid: a.paid === "unknown" ? null : PAID[a.paid],
      structure: partStructureKey(a.partStructure),
      fromAddress: !!a.std?.landPricePerSqm,
      built: a.violations.some(createsFloor) ? { low: builtFor(a, true), high: builtFor(a, false), known: a.partBuilt != null && a.partBuilt !== "unknown" } : null,
      lowAsPanel: a.violations.some(createsFloor) && structUnknown(a),
    };
    cost = {
      total: { low: low.fine.total + low.tax.total, high: high.fine.total + high.tax.total },
      fine: { low: low.fine.total, high: high.fine.total },
      tax: { low: low.tax.total, high: high.tax.total },
    };
    if (high.fine.total === 0) fineZero = "all";
    else if (low.fine.total === 0) fineZero = "low";
    if (a.violations.some(createsFloor))
      notes.push("허가가 필요했던 증축·건축이면 1회분 비율이 100%, 신고만 하면 됐던 작은 증축이면 70%입니다. 범위의 낮은 쪽이 70%이고, 어느 쪽인지는 건축사가 확인합니다.");
    if (a.violations.some(createsFloor)) {
      const [y0, y1] = BUILT_RANGE[a.partBuilt ?? "unknown"];
      notes.push(a.partBuilt && a.partBuilt !== "unknown"
        ? `지은 해는 ${y0}~${y1}년으로 계산했습니다. 오래될수록 금액이 줄어듭니다.`
        : `언제 지었는지 몰라 낮은 쪽은 ${y0}년, 높은 쪽은 ${y1}년에 지은 것으로 계산했습니다. 오래될수록 금액이 크게 줄어들므로, 항공사진 등으로 지은 때를 확인하면 범위가 좁아집니다.`);
      if (structUnknown(a)) notes.push("그 부분의 구조를 몰라 낮은 쪽은 샌드위치 판넬, 높은 쪽은 건물과 같은 구조로 계산했습니다. 구조를 고르면 범위가 좁아집니다.");
    }
    if (smallKnown) notes.push("60㎡ 이하 세대라서 이행강제금을 최대 감경(절반)으로 계산했습니다. 지자체 조례에 따라 덜 줄어 금액이 높아질 수 있습니다.");
    else if (smallPossible) notes.push("세대 넓이가 60㎡ 이하라면 지자체 조례에 따라 이행강제금이 최대 절반까지 줄어듭니다. 범위의 낮은 쪽이 그 경우입니다.");
  }

  const documents = [
    a.violations.includes("whole_building")
      ? "건물을 지은 시기를 보여 주는 자료: 항공사진, 공사 계약서·영수증, 전기·수도 개통 기록 (건축물대장이 없으므로 특히 중요)"
      : "건축물대장 (정부24에서 무료로 볼 수 있습니다)",
    "2023년 말 이전에 지금 모습이었다는 자료: 항공사진·로드뷰 캡처, 공사 계약서·영수증 등",
    "위반 부분 사진 (안팎 모두)",
    "대지 소유 또는 사용 권리 서류: 등기부등본, 토지 사용 승낙서 등",
    ...(a.paid !== "never" ? ["이행강제금 고지서·납부 영수증"] : []),
    ...(isNgs(a) ? ["2023년 이전부터 집으로 썼다는 자료: 전입 기록, 임대차 계약서, 공과금 고지서"] : []),
  ];

  // 안 맞는 것부터 보여 줌 (대상 아님 결과 위에 '맞습니다'가 먼저 나오지 않도록)
  const order = { no: 0, check: 1, ok: 2 } as const;
  reasons.sort((x, y) => order[x.tone] - order[y.tone]);
  return { verdict, fineZero, registerConflict, reasons, cost, notes, documents, basis, engine: { eligibility: elig, estimate: estimateMid, result: estimateOut } };
}

export function areaLabel(a: EasyArea): string {
  if (a === "unknown") return "모름";
  const [lo, hi] = AREA_RANGE[a];
  return `${lo}~${hi}㎡`;
}
