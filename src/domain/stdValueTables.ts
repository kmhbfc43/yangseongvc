/**
 * 건축물 시가표준액 지수표 (오피스텔 외 건축물)
 * 시가표준액(㎡당) = 건물신축가격기준액 × 구조지수 × 용도지수 × 위치지수 × 경과연수별 잔가율 × 가감산율, 천원 미만 절사
 *
 * 출처: 지방세 시가표준액 조사·산정 기준 (행정안전부 훈령 제417호, 2025.12.29) 제19조, 별표 4·5·6·7.
 * ⚠️ 원문 PDF의 표가 펼쳐진 텍스트로만 확인되어 구조지수 값과 묶음은 건축사가 원문과 대조해야 함
 *    (LEGAL_REVIEW D7). 값을 바꿀 때는 이 파일만 고치면 됨.
 */
export const STD_TABLE_SOURCE = "지방세 시가표준액 조사·산정 기준(행안부 훈령 제417호, 2025.12.29) 별표 4~7";

export type StructureKey =
  | "log" | "timber_frame" | "src" | "rc" | "rahmen_stone_pc" | "steel" | "brick" | "reinforced"
  | "cement_brick" | "wood" | "light_steel" | "block" | "wire_panel" | "panel" | "earth" | "container" | "pipe";

/** 별표 4 구조지수 + 별표 7 내용연수·매년 상각률 (최종연도 잔가율 10%) */
export const STRUCTURES: Record<StructureKey, { label: string; index: number; life: number; rate: number }> = {
  log: { label: "통나무조", index: 1.35, life: 50, rate: 0.018 },
  timber_frame: { label: "목구조", index: 1.25, life: 30, rate: 0.03 },
  src: { label: "철골(철골철근)콘크리트조", index: 1.2, life: 50, rate: 0.018 },
  rc: { label: "철근콘크리트조", index: 1.0, life: 40, rate: 0.0225 },
  rahmen_stone_pc: { label: "라멘조·석조·프리캐스트콘크리트조", index: 1.0, life: 30, rate: 0.03 },
  steel: { label: "철골조·스틸하우스조", index: 1.0, life: 20, rate: 0.045 },
  brick: { label: "연와조(벽돌조)", index: 1.0, life: 20, rate: 0.045 },
  reinforced: { label: "보강콘크리트조·보강블록조", index: 0.95, life: 20, rate: 0.045 },
  cement_brick: { label: "시멘트벽돌조·황토조·ALC조", index: 0.9, life: 20, rate: 0.045 },
  wood: { label: "목조", index: 0.83, life: 20, rate: 0.045 },
  light_steel: { label: "경량철골조", index: 0.65, life: 10, rate: 0.09 },
  block: { label: "시멘트블록조", index: 0.6, life: 10, rate: 0.09 },
  wire_panel: { label: "와이어패널조", index: 0.6, life: 20, rate: 0.045 },
  panel: { label: "조립식패널조·FRP패널조", index: 0.55, life: 10, rate: 0.09 },
  earth: { label: "석회 및 흙벽돌조·돌담 및 토담조", index: 0.35, life: 10, rate: 0.09 },
  container: { label: "컨테이너건물", index: 0.3, life: 10, rate: 0.09 },
  pipe: { label: "철파이프조", index: 0.3, life: 10, rate: 0.09 },
};
export const FINAL_RESIDUAL = 0.1;

/** 별표 5 용도지수 (이 플랫폼에서 쓰는 것만) */
export type UsageKey = "housing" | "apartment" | "commercial";
export const USAGES: Record<UsageKey, { label: string; index: number }> = {
  housing: { label: "주거용(단독·다가구·다세대·연립)", index: 0.91 },
  apartment: { label: "아파트", index: 1.0 },
  commercial: { label: "근린생활시설(판매·영업·사무)", index: 1.12 },
};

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
  if (/경량철골/.test(s)) return "light_steel";
  if (/철근콘크리트|RC조/i.test(s)) return "rc";
  if (/라멘|프리캐?스트|프리케스트|PC조|석구조|석조/.test(s)) return "rahmen_stone_pc";
  if (/조립식|판넬|패널|샌드위치|FRP/i.test(s)) return /와이어/.test(s) ? "wire_panel" : "panel";
  if (/보강/.test(s)) return "reinforced";
  if (/시멘트벽돌|황토|ALC/i.test(s)) return "cement_brick";
  if (/블록|블럭/.test(s)) return "block";
  if (/벽돌|연와|조적/.test(s)) return "brick";
  if (/통나무/.test(s)) return "log";
  if (/목구조/.test(s)) return "timber_frame";
  if (/목조/.test(s)) return "wood";
  if (/컨테이너/.test(s)) return "container";
  if (/파이프/.test(s)) return "pipe";
  if (/철골|강구조|스틸/.test(s)) return "steel";
  return null;
}
