/**
 * 변경 후 양성화 내역 — 불러온 대장 값(변경 전)에 양성화할 부분을 더해 변경 후 개요를 만듭니다.
 * 현장조사 전에는 예비 입력(도면·항공사진·소유자 설명)으로, 현장조사 뒤에는 실측값으로 같은 계산을 합니다.
 * Pure (no I/O). 건폐율·용적률은 참고 계산이며 판정하지 않습니다.
 */
import { STRUCTURES, USAGES, type StructureKey, type UsageKey } from "./stdValueTables";

export type PlanKind = "unpermitted" | "bcr_excess" | "far_excess" | "unreported" | "other";

export interface PlanItem {
  /** 위치: 옥탑, 3층, 지하1층, 마당 … */
  floor: string;
  /** 내용: 옥탑방 증축, 발코니 확장 … */
  label: string;
  kind: PlanKind;
  /** ㎡ */
  area: number;
  /** 비우면 건물과 같음 */
  structure: StructureKey | "";
  /** 비우면 건물과 같음 */
  usage: UsageKey | "";
  /** 바닥면적이 새로 생김 (연면적에 더함) */
  createsFloorArea: boolean;
  /** 건축면적이 늘어남 (1층 증축·별동·마당 구조물) */
  addsFootprint: boolean;
  /** 층이 하나 늘어남 (옥탑을 층으로 볼 때 등) */
  addsStorey: boolean;
}

export interface Plan {
  items: PlanItem[];
  updatedAt: string;
}

/** 변경 전 (건축물대장 표제부) */
export interface BuildingBefore {
  totalFloorArea: number | null;
  /** 용적률 산정용 연면적 (없으면 연면적으로 대신) */
  farFloorArea: number | null;
  buildingArea: number | null;
  siteArea: number | null;
  floorsAbove: number | null;
  floorsBelow: number | null;
  structure: string | null;
  mainPurpose: string | null;
  bcr: number | null;
  far: number | null;
}

export interface PlanRow {
  label: string;
  before: string | null;
  after: string | null;
  changed: boolean;
  note?: string;
}

export interface PlanSummary {
  rows: PlanRow[];
  works: { extension: boolean; repair: boolean; useChange: boolean };
  /** 양성화 면적 합 (바닥면적이 생기는 것만) */
  addedFloorArea: number;
  hints: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const sqm = (x: number | null) => (x == null ? null : `${r2(x).toLocaleString("ko-KR")}㎡`);
const pct = (x: number | null) => (x == null ? null : `${r2(x).toLocaleString("ko-KR")}%`);
const plus = (x: number) => (x > 0 ? ` (+${r2(x).toLocaleString("ko-KR")}㎡)` : "");
const underground = (floor: string) => /^\s*(지하|B\d)/i.test(floor);
const usageName = (k: UsageKey) => USAGES[k].label.replace(/\s*\(.*$/, "");
const WORK_NAMES = { extension: "증축", repair: "대수선", useChange: "용도변경" } as const;

export function summarizePlan(before: BuildingBefore | null, items: PlanItem[], opts: { nfHousing?: boolean; unitIncrease?: boolean } = {}): PlanSummary {
  const b = before ?? { totalFloorArea: null, farFloorArea: null, buildingArea: null, siteArea: null, floorsAbove: null, floorsBelow: null, structure: null, mainPurpose: null, bcr: null, far: null };
  const vs = items.filter((x) => x.area > 0);
  const floorAdd = vs.filter((x) => x.createsFloorArea).reduce((s, x) => s + x.area, 0);
  const farAdd = vs.filter((x) => x.createsFloorArea && !underground(x.floor)).reduce((s, x) => s + x.area, 0);
  const footAdd = vs.filter((x) => x.addsFootprint).reduce((s, x) => s + x.area, 0);
  const storeysUp = vs.filter((x) => x.addsStorey && !underground(x.floor)).length;
  const storeysDown = vs.filter((x) => x.addsStorey && underground(x.floor)).length;
  const hints: string[] = [];

  const works = {
    extension: vs.some((x) => x.createsFloorArea && x.kind !== "other"),
    // permitFacts(신고서 체크리스트)와 같은 기준
    repair: !!opts.unitIncrease || vs.some((x) => x.kind === "other" && !opts.nfHousing),
    useChange: !!opts.nfHousing,
  };
  const workText = (Object.keys(WORK_NAMES) as (keyof typeof WORK_NAMES)[]).filter((k) => works[k]).map((k) => WORK_NAMES[k]).join(", ");

  const rows: PlanRow[] = [];
  const row = (label: string, before: string | null, after: string | null, note?: string) =>
    rows.push({ label, before, after, changed: before !== after, ...(note ? { note } : {}) });

  row("행위 구분", null, workText || null, "입력한 항목으로 고른 추정 — 신고서에서 확인");

  const totalAfter = b.totalFloorArea != null ? b.totalFloorArea + floorAdd : null;
  row("연면적", sqm(b.totalFloorArea), totalAfter != null ? `${sqm(totalAfter)}${plus(floorAdd)}` : floorAdd > 0 ? `+${sqm(floorAdd)}` : sqm(null));

  const baAfter = b.buildingArea != null ? b.buildingArea + footAdd : null;
  row("건축면적", sqm(b.buildingArea), baAfter != null ? `${sqm(baAfter)}${plus(footAdd)}` : footAdd > 0 ? `+${sqm(footAdd)}` : null);

  const site = b.siteArea && b.siteArea > 0 ? b.siteArea : null;
  if (site) {
    const bcrAfter = baAfter != null ? (baAfter / site) * 100 : null;
    row("건폐율", pct(b.bcr ?? (b.buildingArea != null ? (b.buildingArea / site) * 100 : null)), pct(bcrAfter), "참고 계산 (건축면적 ÷ 대지면적)");
    const farBase = b.far != null ? (b.far / 100) * site : b.farFloorArea ?? b.totalFloorArea;
    const farAfter = farBase != null ? ((farBase + farAdd) / site) * 100 : null;
    row("용적률", pct(b.far ?? (farBase != null ? (farBase / site) * 100 : null)), pct(farAfter), "참고 계산 (지하 제외 바닥면적 ÷ 대지면적)");
  }

  const floors = (up: number | null, down: number | null) =>
    up == null && down == null ? null : `지상 ${up ?? "?"}층${down ? `, 지하 ${down}층` : ""}`;
  row("층수", floors(b.floorsAbove, b.floorsBelow),
    floors(b.floorsAbove != null ? b.floorsAbove + storeysUp : storeysUp || null, (b.floorsBelow ?? 0) + storeysDown || (b.floorsBelow ?? null)));

  const extraStructs = [...new Set(vs.filter((x) => x.structure).map((x) => STRUCTURES[x.structure as StructureKey].building))].filter((s) => s !== b.structure);
  row("구조", b.structure, extraStructs.length ? `${b.structure ?? "건물 구조"} (양성화 부분: ${extraStructs.join(", ")})` : b.structure);

  const extraUses = [...new Set(vs.filter((x) => x.usage).map((x) => usageName(x.usage as UsageKey)))].filter((u) => u !== b.mainPurpose && u !== "주택");
  row("용도", b.mainPurpose, extraUses.length ? `${b.mainPurpose ?? "건물 용도"} (일부 ${extraUses.join(", ")})` : b.mainPurpose);

  if (vs.length === 0) hints.push("양성화할 부분을 한 줄 이상 적으면 변경 후 개요가 계산됩니다.");
  if (vs.some((x) => x.createsFloorArea && !x.addsFootprint && /^\s*(1층|마당|별동)/.test(x.floor)))
    hints.push("1층·마당·별동 증축인데 「건축면적 증가」가 꺼져 있습니다 — 건폐율 계산에 넣을지 확인하세요.");
  if (vs.some((x) => /옥탑/.test(x.floor + x.label) && x.createsFloorArea && !x.addsStorey))
    hints.push("옥탑 부분이 있습니다 — 층수에 넣을지(건축법 시행령 제119조 제1항 제9호, 건축면적의 1/8 기준) 현장에서 확인한 뒤 「층수 증가」를 고르세요.");
  return { rows, works, addedFloorArea: r2(floorAdd), hints };
}
