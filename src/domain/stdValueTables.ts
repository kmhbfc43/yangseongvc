/**
 * 건축물 시가표준액 지수표 (오피스텔 외 건축물)
 * 시가표준액(㎡당) = 건물신축가격기준액 × 구조지수 × 용도지수 × 위치지수 × 경과연수별 잔가율 × 가감산율, 천원 미만 절사
 *
 * 출처: 지방세 시가표준액 조사·산정 기준 (행정안전부 훈령 제417호, 2025.12.29) 제19조, 별표 4·5·6·7·8.
 * ⚠️ 원문 PDF의 표가 펼쳐진 텍스트로만 확인되어 구조지수 값과 묶음은 건축사가 원문과 대조해야 함
 *    (LEGAL_REVIEW D7). 값을 바꿀 때는 이 파일만 고치면 됨.
 */
export const STD_TABLE_SOURCE = "지방세 시가표준액 조사·산정 기준(행안부 훈령 제417호, 2025.12.29) 별표 4~8";

export type StructureKey =
  | "log" | "timber_frame" | "src" | "rc" | "rahmen_stone_pc" | "stone" | "pc" | "steel" | "steel_house" | "brick" | "reinforced"
  | "cement_brick" | "wood" | "light_steel" | "block" | "wire_panel" | "panel" | "earth" | "container" | "pipe";

/**
 * 별표 4 구조지수 + 별표 7 내용연수·매년 상각률 (최종연도 잔가율 10%).
 * label = 과세(시가표준액)에서 쓰는 구조 이름 — 이행강제금·과태료 계산은 이 분류로.
 * building = 건축물대장·건축법 서식에 쓰는 구조 이름 — 신고서·현장조사서에는 이 이름으로 (대표 건축사 2026-12-19).
 * 과세 → 건축은 하나로 정해지지만, 건축 → 과세는 여러 개일 수 있음 (경량철골구조 = 경량철골조·조립식패널조·컨테이너·스틸하우스조).
 */
export const STRUCTURES: Record<StructureKey, { label: string; building: string; index: number; life: number; rate: number }> = {
  log: { label: "통나무조", building: "통나무구조", index: 1.35, life: 50, rate: 0.018 },
  timber_frame: { label: "목구조", building: "일반목구조", index: 1.25, life: 30, rate: 0.03 },
  src: { label: "철골(철골철근)콘크리트조", building: "철골철근콘크리트구조", index: 1.2, life: 50, rate: 0.018 },
  rc: { label: "철근콘크리트조", building: "철근콘크리트구조", index: 1.0, life: 40, rate: 0.0225 },
  rahmen_stone_pc: { label: "라멘조", building: "철근콘크리트구조", index: 1.0, life: 30, rate: 0.03 },
  stone: { label: "석조", building: "석구조", index: 1.0, life: 30, rate: 0.03 },
  pc: { label: "프리캐스트콘크리트조", building: "프리케스트콘크리트구조", index: 1.0, life: 30, rate: 0.03 },
  steel: { label: "철골조", building: "일반철골구조", index: 1.0, life: 20, rate: 0.045 },
  steel_house: { label: "스틸하우스조", building: "경량철골구조", index: 1.0, life: 20, rate: 0.045 },
  brick: { label: "연와조(벽돌조)", building: "벽돌구조", index: 1.0, life: 20, rate: 0.045 },
  reinforced: { label: "보강콘크리트조·보강블록조", building: "블록구조", index: 0.95, life: 20, rate: 0.045 },
  cement_brick: { label: "시멘트벽돌조·황토조·ALC조", building: "벽돌구조", index: 0.9, life: 20, rate: 0.045 },
  wood: { label: "목조", building: "일반목구조", index: 0.83, life: 20, rate: 0.045 },
  light_steel: { label: "경량철골조", building: "경량철골구조", index: 0.65, life: 10, rate: 0.09 },
  block: { label: "시멘트블록조", building: "블록구조", index: 0.6, life: 10, rate: 0.09 },
  wire_panel: { label: "와이어패널조", building: "기타구조", index: 0.6, life: 20, rate: 0.045 },
  panel: { label: "조립식패널조·FRP패널조", building: "경량철골구조", index: 0.55, life: 10, rate: 0.09 },
  earth: { label: "석회 및 흙벽돌조·돌담 및 토담조", building: "기타조적구조", index: 0.35, life: 10, rate: 0.09 },
  container: { label: "컨테이너건물", building: "경량철골구조", index: 0.3, life: 10, rate: 0.09 },
  pipe: { label: "철파이프조", building: "강파이프구조", index: 0.3, life: 10, rate: 0.09 },
};
export const STRUCTURE_KEYS = Object.keys(STRUCTURES) as StructureKey[];

/** 신고서·현장조사서에 적을 건축 구조 이름 */
export const buildingStructureName = (k: StructureKey) => STRUCTURES[k].building;

/**
 * 건축물대장 구조 이름 → 과세 분류 후보 (구조지수 높은 순).
 * 「경량철골구조」처럼 후보가 여럿이면 건축사가 현장에서 골라야 함.
 */
export function taxStructureOptions(registerText: string | null | undefined): StructureKey[] {
  const s = (registerText ?? "").replace(/\s/g, "");
  if (!s) return [];
  // 가장 긴 이름으로 맞춤 (「철골철근콘크리트구조」가 「철근콘크리트구조」에도 걸리지 않게)
  const hits = STRUCTURE_KEYS.filter((k) => s.includes(STRUCTURES[k].building));
  const longest = Math.max(0, ...hits.map((k) => STRUCTURES[k].building.length));
  const exact = hits.filter((k) => STRUCTURES[k].building.length === longest);
  const keys = exact.length ? exact : ((k) => (k ? [k] : []))(structureFromRegister(s));
  return [...keys].sort((a, b) => STRUCTURES[b].index - STRUCTURES[a].index);
}

export const FINAL_RESIDUAL = 0.1;

/** 건물신축가격기준액 유형 (주거용·상업용·공업용·농수산용 — 유형마다 기준액이 다름) */
export type UsageGroup = "residential" | "commercial" | "industrial" | "agricultural";
export const USAGE_GROUP_LABEL: Record<UsageGroup, string> = { residential: "주거용", commercial: "상업용", industrial: "공업용", agricultural: "농수산용" };

/**
 * 별표 5 용도지수 — 특정건축물(주택·근생)과 그 위반 부분에 나올 만한 행만.
 * key는 저장된 사건과 호환되도록 유지 (housing·apartment·commercial은 예전부터 있던 값)
 */
export type UsageKey =
  | "housing" | "farm_house" | "apartment"
  | "commercial" | "workshop"
  | "warehouse"
  | "farm_storage" | "cold_storage" | "livestock" | "crop" | "rural_shelter";
export const USAGES: Record<UsageKey, { label: string; index: number; group: UsageGroup; row: string; note?: string }> = {
  housing: { label: "주택 (단독·다중·다가구·다세대·연립·도시형 생활주택·기숙사)", index: 0.91, group: "residential", row: "Ⅰ-2·3·4·6" },
  farm_house: { label: "전업농어가주택·광산주택 등 기타 주거용", index: 0.87, group: "residential", row: "Ⅰ-5",
    note: "농어업을 전업으로 하는 집만 해당합니다. 겸업이거나 농가가 아니면 주택(0.91)으로 고르세요." },
  apartment: { label: "아파트", index: 1.0, group: "residential", row: "Ⅰ-1" },
  commercial: { label: "근린생활시설 (상점·음식점·사무실·의원·이용원 등)", index: 1.12, group: "commercial", row: "Ⅱ-3·20·22·30" },
  workshop: { label: "제조업소·수리점 (바닥면적 합계 500㎡ 미만)", index: 0.95, group: "industrial", row: "Ⅲ-4" },
  warehouse: { label: "창고 (주거용·사무실용·냉동냉장·전업농어가 창고 제외)", index: 0.8, group: "industrial", row: "Ⅲ-7",
    note: "집에 딸려 집 물건을 두는 창고는 주거용(주택 지수)으로 봅니다." },
  farm_storage: { label: "전업농어가 창고", index: 0.49, group: "agricultural", row: "Ⅳ-6" },
  cold_storage: { label: "저온저장고", index: 0.74, group: "agricultural", row: "Ⅳ-7" },
  livestock: { label: "축사·가축시설 (양계·양돈·퇴비장·가축용 창고 등)", index: 0.37, group: "agricultural", row: "Ⅳ-2" },
  crop: { label: "작물재배사·온실·건조장 등 식물 관련 시설", index: 0.37, group: "agricultural", row: "Ⅳ-5" },
  rural_shelter: { label: "농촌체류형 쉼터", index: 0.85, group: "agricultural", row: "Ⅳ-8" },
};
export const USAGE_KEYS = Object.keys(USAGES) as UsageKey[];

/** 건축물대장 주용도·기타용도 → 용도지수 행. 모르면 null (건물 유형 기준값 사용) */
export function usageFromRegister(main: string | null | undefined, etc?: string | null): UsageKey | null {
  const s = `${main ?? ""} ${etc ?? ""}`.replace(/\s/g, "");
  if (!s) return null;
  if (/농가주택|농어가주택|어가주택|광산주택/.test(s)) return "farm_house";
  if (/아파트/.test(s)) return "apartment";
  if (/주택|기숙사/.test(s)) return "housing";
  if (/근린생활/.test(s)) return /제조업소|수리점/.test(s) ? "workshop" : "commercial";
  if (/저온저장/.test(s)) return "cold_storage";
  if (/축사|양계|양돈|돈사|우사|계사|가축/.test(s)) return "livestock";
  if (/재배사|온실|버섯|건조장/.test(s)) return "crop";
  if (/농촌체류형쉼터/.test(s)) return "rural_shelter";
  if (/창고/.test(s)) return /농/.test(s) ? "farm_storage" : "warehouse";
  return null;
}

/**
 * 별표 8 가감산율 중 특정건축물에 나올 만한 항목. 둘 이상이면 증감률을 더해 적용 (1 − 0.05 − 0.10 = 0.85).
 * ⚠️ 적용 제외 조건이 따로 붙은 항목이 있어 건축사가 원문 대조 (LEGAL_REVIEW D9)
 */
export type AdjustKey = "detached_le60" | "detached_le85" | "steel_light_wall" | "container_le30" | "open_wall_25" | "open_wall_50" | "open_wall_75" | "garage";
export const ADJUSTMENTS: Record<AdjustKey, { label: string; rate: number; note?: string }> = {
  detached_le60: { label: "단독주택 1구 연면적 60㎡ 이하", rate: -0.05, note: "다가구주택은 제외될 수 있습니다." },
  detached_le85: { label: "단독주택 1구 연면적 60㎡ 초과 85㎡ 이하", rate: -0.03, note: "다가구주택은 제외될 수 있습니다." },
  steel_light_wall: { label: "철골조인데 벽이 조립식패널·칼라강판·시멘트블록·슬레이트", rate: -0.1 },
  container_le30: { label: "연면적 30㎡ 이하 컨테이너 가설건축물", rate: -0.2 },
  open_wall_25: { label: "무벽 농수산용 건물 (벽 없는 면적 1/4 이상 2/4 미만)", rate: -0.2 },
  open_wall_50: { label: "무벽 농수산용 건물 (벽 없는 면적 2/4 이상 3/4 미만)", rate: -0.3 },
  open_wall_75: { label: "무벽 농수산용 건물 (벽 없는 면적 3/4 이상)", rate: -0.4 },
  garage: { label: "주택의 차고", rate: -0.45, note: "주택과 다른 용도가 섞인 건물의 주택 외 차고에는 적용하지 않습니다." },
};
export const ADJUST_KEYS = Object.keys(ADJUSTMENTS) as AdjustKey[];
/** 고른 가감 항목 → 가감산율 (증감률 합산, 0.1 미만으로 내려가지 않게) */
export function adjustmentRate(keys: readonly AdjustKey[]): number {
  const r = 1 + keys.reduce((s, k) => s + (ADJUSTMENTS[k]?.rate ?? 0), 0);
  return Math.max(0.1, Math.round(r * 100) / 100);
}
/** 단독주택 1구 연면적으로 감산 항목 제안 */
export function detachedAdjustFor(area: number | null | undefined): AdjustKey | null {
  if (area == null || !(area > 0)) return null;
  return area <= 60 ? "detached_le60" : area <= 85 ? "detached_le85" : null;
}

/** 별표 6 위치지수: 건물 부속토지 ㎡당 개별공시지가 (천원) — [이하 상한, 지수] */
export const LOCATION_BRACKETS: [number, number][] = [
  [10, 0.8], [30, 0.82], [50, 0.84], [100, 0.86], [150, 0.88], [200, 0.9], [350, 0.92], [500, 0.94], [650, 0.96], [800, 0.98],
  [1_000, 1.0], [1_200, 1.03], [1_600, 1.06], [2_000, 1.09], [2_500, 1.12], [3_000, 1.15], [4_000, 1.18], [5_000, 1.21],
  [6_000, 1.24], [7_000, 1.27], [8_000, 1.3], [9_000, 1.33], [10_000, 1.36], [20_000, 1.4], [30_000, 1.45], [40_000, 1.5],
  [50_000, 1.55], [60_000, 1.6], [70_000, 1.63], [80_000, 1.66],
];
export const LOCATION_TOP = 1.69;

export function locationIndex(landPricePerSqmWon: number): { index: number; bracket: string } {
  const k = landPricePerSqmWon / 1000;
  let lo = 0;
  for (const [hi, idx] of LOCATION_BRACKETS) {
    if (k <= hi) return { index: idx, bracket: `${lo ? `${lo.toLocaleString("ko-KR")}천원 초과 ` : ""}${hi.toLocaleString("ko-KR")}천원 이하` };
    lo = hi;
  }
  return { index: LOCATION_TOP, bracket: "80,000천원 초과" };
}

export function residualRate(s: StructureKey, ageYears: number): number {
  const { rate } = STRUCTURES[s];
  const r = 1 - rate * Math.max(0, ageYears);
  return Math.max(FINAL_RESIDUAL, Math.round(r * 10_000) / 10_000);
}

/** 건축물대장 구조 이름(strctCdNm·기타구조) → 지수표 구조. 모르면 null */
export function structureFromRegister(text: string | null | undefined): StructureKey | null {
  const s = (text ?? "").replace(/\s/g, "");
  if (!s) return null;
  if (/철골철근콘크리트|철골콘크리트|SRC/i.test(s)) return "src";
  if (/스틸하우스/.test(s)) return "steel_house";
  if (/컨테이너/.test(s)) return "container";
  if (/조립식|판넬|패널|샌드위치|FRP/i.test(s)) return /와이어/.test(s) ? "wire_panel" : "panel";
  if (/경량철골/.test(s)) return "light_steel";
  if (/프리캐?스트|프리케스트|PC조/i.test(s)) return "pc";
  if (/라멘/.test(s)) return "rahmen_stone_pc";
  if (/철근콘크리트|RC조/i.test(s)) return "rc";
  if (/석구조|석조/.test(s)) return "stone";
  if (/보강/.test(s)) return "reinforced";
  if (/시멘트벽돌|황토|ALC/i.test(s)) return "cement_brick";
  if (/흙벽돌|토담|돌담|석회/.test(s)) return "earth";
  if (/블록|블럭/.test(s)) return "block";
  if (/벽돌|연와|조적/.test(s)) return "brick";
  if (/통나무/.test(s)) return "log";
  if (/목구조/.test(s)) return "timber_frame";
  if (/목조/.test(s)) return "wood";
  if (/파이프/.test(s)) return "pipe";
  if (/철골|강구조|스틸/.test(s)) return "steel";
  return null;
}
