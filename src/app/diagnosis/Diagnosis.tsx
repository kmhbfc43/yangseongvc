"use client";
import { siteAddress } from "@/domain/address";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { checkEligibility, estimateCase, stdValuePerSqm, locationIndex, residualRate, structureFromRegister, usageFromRegister, STRUCTURES, USAGES, type StructureKey, type UsageKey } from "@/domain";
import type { ExclusionZone } from "@/domain/eligibility";
import { api } from "../_components/api";
import ApplyForm from "../_components/ApplyForm";
import ParcelMap from "../_components/ParcelMap";
import { Picto, type PictoName } from "../_components/Pictos";
import { PrintHead, ResultShare, shareLink, shareText } from "../_components/ResultShare";
import { LedgerAfter, SHORT_VIOLATION } from "../_components/Ledger";
import CalcBasis from "../_components/CalcBasis";
import { cleanAddressQuery } from "@/addressQuery";
import { EASY_HANDOFF_KEY, easyToDiagnosis, type EasyHandoff } from "@/domain/easyToDiagnosis";
import type { FormState, Kind, LandRight } from "../_components/selfCheckForm";

/* ───────────────── 상태 ───────────────── */
type Building = "villa" | "multi_household" | "detached" | "farm_house" | "ngs_building";
/** 단독주택 면적 기준을 따르는 건물 (농어가주택은 용도지수만 다름) */
const DETACHED = (b: Building | null) => b === "detached" || b === "farm_house";
type VType = "rooftop" | "balcony" | "piloti" | "whole_building" | "split_units" | "ngs_housing";
type Permit = "permit" | "report" | "unknown";
type YNU = "yes" | "no" | "unknown";
/** 위반 부분 구조: 건물과 같음 또는 별표 4의 구조 하나 */
type ItemStruct = "same" | StructureKey;
interface Item { id: string; type: VType; area: number; permit: Permit; penalized: boolean; structure: ItemStruct; year: number }
interface W {
  parcel: Record<string, string | null> | null; roadAddr: string; jibunAddr: string; mainPurpose: string | null;
  building: Building | null;
  legalTotal: number; allResidential: boolean; legalResi: number; unitLegal: number;
  items: Item[];
  completed: YNU; nfSince: YNU;
  priorCount: number; priorPaid: number; unpaid: YNU; unpaidAmount: number;
  landRight: LandRight; road: "ok" | "narrow" | "unknown"; zones: ExclusionZone[];
  stdMode: "computed" | "official"; official: number;
  /** 시가표준액 지수표 계산용: 건물 구조, 사용승인(신축) 연도, ㎡당 개별공시지가 */
  structure: StructureKey; builtYear: number; landPrice: number; landPriceYear: number | null; structureText: string | null;
}
const EMPTY: W = {
  parcel: null, roadAddr: "", jibunAddr: "", mainPurpose: null, building: null,
  legalTotal: 0, allResidential: true, legalResi: 0, unitLegal: 0, items: [],
  completed: "yes", nfSince: "yes", priorCount: 0, priorPaid: 0, unpaid: "no", unpaidAmount: 0,
  landRight: "owned", road: "ok", zones: [], stdMode: "computed", official: 0,
  structure: "rc", builtYear: 0, landPrice: 0, landPriceYear: null, structureText: null,
};
const STORE = "diagnosis-v2";
const STEPS = ["address", "building", "size", "items", "completed", "history", "site", "value"] as const;
type Step = (typeof STEPS)[number];

const BUILDINGS: [Building, string, string][] = [
  ["villa", "빌라(다세대주택)", "세대마다 따로 등기된 공동주택"],
  ["multi_household", "다가구주택", "건물 하나로 등기, 여러 가구가 삶"],
  ["detached", "단독주택", "한 가구가 사는 집"],
  ["farm_house", "농어가주택", "농사·어업을 전업으로 하는 집 · 시가표준액 지수 0.87"],
  ["ngs_building", "상가주택", "상가(근린생활시설)로 허가받고 집으로 쓰는 건물"],
];
const VTYPES: [VType, string, string][] = [
  ["rooftop", "옥상에 방·창고를 지음", "옥탑, 판넬 지붕"],
  ["balcony", "베란다·발코니를 넓힘", "샷시로 막고 방으로 씀"],
  ["piloti", "1층 주차장(필로티)을 막음", "방·창고로 씀"],
  ["whole_building", "별채나 건물 전체를 지음", "허가 없이 새로 지음"],
  ["split_units", "방을 나눠 세대를 늘림", "한 집을 여러 집으로"],
  ["ngs_housing", "상가를 집으로 씀", "용도만 바꿈 (넓이 안 늘어남)"],
];
const V_LABEL = Object.fromEntries(VTYPES.map(([k, t]) => [k, t])) as Record<VType, string>;
const ADDS_FLOOR = (t: VType) => t === "rooftop" || t === "balcony" || t === "piloti" || t === "whole_building";
const ZONES: [ExclusionZone, string][] = [
  ["greenbelt", "개발제한구역(그린벨트)"], ["planning_facility_site", "도로·공원 등 도시계획시설 부지"], ["road_side_zone", "접도구역"],
  ["military_protection", "군사시설 보호구역"], ["urban_development_zone", "도시개발구역"], ["redevelopment_zone", "재개발·재건축 정비구역"],
  ["protected_forest", "보전산지"], ["disaster_or_env_zone", "상습 재해구역 등"],
];
const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const manwon = (n: number) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString("ko-KR")}만 원` : won(n));
let seq = 0;
// 옥탑은 판넬로 짓는 경우가 많아 판넬을 기본으로, 나머지는 건물과 같은 구조. 지은 해 모르면 2023년(가장 높게 계산)
const newItem = (type: VType): Item => ({ id: `i${Date.now()}${++seq}`, type, area: type === "balcony" ? 5 : 15, permit: "unknown", penalized: false, structure: type === "rooftop" ? "panel" : "same", year: 2023 });
const ITEM_STRUCT: [ItemStruct, string][] = [["same", "건물과 같음"], ["rc", "철근콘크리트"], ["panel", "샌드위치 판넬"], ["light_steel", "경량철골"], ["steel", "철골"], ["container", "컨테이너"], ["brick", "벽돌"], ["block", "시멘트 블록"], ["wood", "목조"]];
const MAIN_STRUCT: [StructureKey, string, string][] = [
  ["rc", "철근콘크리트", "대부분의 빌라·다가구"], ["brick", "벽돌(연와조)", "오래된 단독·다가구"], ["cement_brick", "시멘트벽돌", ""],
  ["src", "철골철근콘크리트", ""], ["steel", "철골", ""], ["light_steel", "경량철골", ""], ["block", "블록", ""], ["panel", "샌드위치 판넬", ""], ["wood", "목조", ""],
];
const ALL_STRUCT = Object.keys(STRUCTURES) as StructureKey[];

/**
 * 구조 고르기: 자주 쓰는 구조는 버튼, 나머지(철골철근콘크리트·보강블록·통나무 등)는 목록에서.
 * 고른 구조와 구조지수(별표 4)를 바로 아래에 보여 줘서, 대장 구조가 버튼에 없어도 무엇으로 계산하는지 보이게 함.
 */
function StructPick<T extends string>({ value, onChange, chips, sameLabel }: {
  value: T; onChange: (v: T) => void; chips: [T, string][]; sameLabel?: string;
}) {
  const inChips = chips.some(([k]) => k === value);
  const key = (value === "same" ? null : value) as StructureKey | null;
  return (
    <>
      <div className="toggle-row">
        {chips.map(([k, l]) => <button key={k} type="button" className={`chip ${value === k ? "on" : ""}`} onClick={() => onChange(k)}>{l}</button>)}
        <select className={`chip-select ${!inChips ? "on" : ""}`} aria-label="그 밖의 구조" value={inChips ? "" : value}
          onChange={(e) => e.target.value && onChange(e.target.value as T)}>
          <option value="">그 밖의 구조…</option>
          {ALL_STRUCT.map((k) => <option key={k} value={k}>{STRUCTURES[k].label} ({STRUCTURES[k].index}){STRUCTURES[k].label.replace(/조$/, "구조") !== STRUCTURES[k].building ? ` — 대장: ${STRUCTURES[k].building}` : ""}</option>)}
        </select>
      </div>
      <p className="small muted" style={{ margin: "6px 0 0" }}>
        {key ? <>계산: <strong>{STRUCTURES[key].label}</strong> · 구조지수 {STRUCTURES[key].index} · 내용연수 {STRUCTURES[key].life}년 · 신고서에는 {STRUCTURES[key].building}</> : <>계산: {sameLabel ?? "건물과 같은 구조"}</>}
        <span className="muted"> (훈령 제417호 별표 4·7)</span>
      </p>
    </>
  );
}

/* ───────────────── 큰 조작부 ───────────────── */
function Knob({ value, onChange, min = 0, max, step = 1, unit, chips, big }: {
  value: number; onChange: (v: number) => void; min?: number; max: number; step?: number; unit: string; chips?: number[]; big?: (v: number) => string;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v * 100) / 100));
  return (
    <div className="knob">
      <div className="knob-row">
        <button type="button" className="knob-btn" aria-label="줄이기" onClick={() => onChange(clamp(value - step))}>−</button>
        <label className="knob-val">
          <input inputMode="decimal" value={value ? String(value) : ""} placeholder="0"
            onChange={(e) => { const n = Number(e.target.value.replace(/[^\d.]/g, "")); onChange(Number.isFinite(n) ? Math.min(max, n) : 0); }} />
          <span>{unit}</span>
        </label>
        <button type="button" className="knob-btn" aria-label="늘리기" onClick={() => onChange(clamp(value + step))}>+</button>
      </div>
      <input type="range" min={min} max={max} step={step} value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))} aria-label={unit} />
      {big && value > 0 && <div className="knob-big">{big(value)}</div>}
      {chips && <div className="chips">{chips.map((c) => <button type="button" key={c} className={`chip ${c === value ? "on" : ""}`} onClick={() => onChange(c)}>{unit === "년" ? c : c.toLocaleString("ko-KR")}{unit}</button>)}</div>}
    </div>
  );
}

function Cards<T extends string>({ value, onChange, options, pictos }: { value: T | null; onChange: (v: T) => void; options: [T, string, string?][]; pictos?: boolean }) {
  return (
    <div className="opts">
      {options.map(([k, t, d]) => (
        <button key={k} type="button" className={`opt ${pictos ? "" : "plain"}`} aria-pressed={value === k} onClick={() => onChange(k)}>
          {pictos && <Picto name={(k === "farm_house" ? "detached" : k) as unknown as PictoName} />}
          <span><span className="t">{t}</span>{d && <span className="d">{d}</span>}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────────────── 계산 (건축사 계산기와 같은 엔진) ───────────────── */
const KST_YEAR = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric" }).format(new Date()));
/** 용도지수 행: 근생은 근린생활시설, 주택은 대장 용도로 (농가주택 → 전업농어가주택 0.87) */
function usageOf(w: W): UsageKey {
  if (w.building === "ngs_building") return "commercial";
  return w.building === "farm_house" || usageFromRegister(w.mainPurpose) === "farm_house" ? "farm_house" : "housing";
}
function buildingIdx(w: W) {
  const age = w.builtYear > 0 ? Math.max(0, KST_YEAR() - w.builtYear) : 0;
  return {
    structure: String(STRUCTURES[w.structure].index), usage: String(USAGES[usageOf(w)].index),
    location: String(w.landPrice > 0 ? locationIndex(w.landPrice).index : 1), residual: String(residualRate(w.structure, age)),
  };
}
function compute(w: W) {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const items = w.items.filter((x) => x.area > 0);
  const added = items.filter((x) => ADDS_FLOOR(x.type)).reduce((s, x) => s + x.area, 0);
  const type = w.building === "villa" ? "multi_unit" as const : DETACHED(w.building) ? "detached" as const : "multi_household" as const;
  const nf = w.building === "ngs_building" || w.items.some((x) => x.type === "ngs_housing");
  const total = w.legalTotal + added;
  const resi = (w.allResidential ? w.legalTotal : w.legalResi) + added;
  const unitAfter = w.unitLegal + added;
  const eligibility = {
    buildingType: type, completedByCutoff: w.completed,
    totalFloorArea: r2(total), residentialFloorArea: r2(Math.min(resi, total)),
    ...(type === "multi_unit" ? { unitExclusiveAreas: [{ unit: "우리 세대", area: r2(unitAfter) }] } : {}),
    neighborhoodFacilityUsedAsHousing: nf, ...(nf ? { usedAsHousingSinceCutoff: w.nfSince } : {}),
    zones: w.zones.map((z) => ({ zone: z })),
    roadWidthM: w.road === "ok" ? 4 : w.road === "narrow" ? 2.5 : null,
    landRight: w.landRight, hasUnpaidPenalties: w.unpaid === "yes",
  };
  // 낸 횟수를 넣었는데 어느 항목인지 체크하지 않았으면 모든 항목에 낸 것으로 봄 (낸 금액이 빠지도록)
  const anyMarked = items.some((x) => x.penalized);
  const penalizedOf = (x: Item) => (w.priorCount > 0 && !anyMarked ? true : x.penalized);
  const kindOf = (x: Item): Kind => (!ADDS_FLOOR(x.type) ? "other" : x.permit === "report" ? "unreported" : "unpermitted");
  const engineItems = items.map((x, i) => ({
    id: x.id, label: `${i + 1}. ${V_LABEL[x.type]}`, kind: kindOf(x), areaSqm: r2(x.area), previouslyPenalized: penalizedOf(x), createsFloorArea: ADDS_FLOOR(x.type),
    ...(type === "multi_unit" ? { smallTestArea: r2(unitAfter) } : {}),
    // 위반 부분 자기 구조·지은 해 (증축연도를 신축연도로)
    // 넓이가 안 늘어나는 항목(방 쪼개기·근생→주택)은 화면에서 구조·연도를 묻지 않으므로 보내지 않음 → 건물의 구조·사용승인 연도로 계산
    ...(ADDS_FLOOR(x.type) && x.structure !== "same" ? { structure: x.structure as StructureKey } : {}),
    ...(ADDS_FLOOR(x.type) ? { builtYear: x.year } : {}),
  }));
  const kst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const estimate = engineItems.length ? {
    asOfDate: kst,
    stdValue: w.stdMode === "official" && w.official > 0 ? { mode: "official" as const, perSqm: Math.round(w.official) }
      : { mode: "computed" as const, structure: w.structure, usage: usageOf(w),
          landPricePerSqm: w.landPrice > 0 ? Math.round(w.landPrice) : null, landPriceYear: w.landPrice > 0 ? w.landPriceYear : null, builtYear: w.builtYear > 0 ? w.builtYear : null },
    items: engineItems,
    penalty: { isResidential: true, areaForSmallTest: type === "multi_unit" ? null : r2(total) },
    fine: { priorPenaltyCount: w.priorCount, priorPenaltyPaid: w.priorPaid },
    tax: {},
    parking: { unitIncreasingMajorRepair: w.items.some((x) => x.type === "split_units"), neighborhoodFacilityHousing: nf },
    ...(w.unpaid === "yes" && w.unpaidAmount > 0 ? { unpaidPenalties: Math.round(w.unpaidAmount) } : {}),
  } : null;
  // 건축사 계산기(/calc)에서 그대로 다시 열 수 있는 원본 입력
  const form: FormState = {
    v: 1, buildingType: type, completed: w.completed,
    legalTotal: String(w.legalTotal || ""), legalResi: String(w.allResidential ? w.legalTotal || "" : w.legalResi || ""),
    units: type === "multi_unit" ? [{ unit: "우리 세대", legal: String(w.unitLegal || "") }] : [],
    violations: items.map((x, i) => ({ id: x.id, label: `${i + 1}. ${V_LABEL[x.type]}`, kind: kindOf(x), area: String(x.area), residential: true, createsFloorArea: ADDS_FLOOR(x.type), previouslyPenalized: penalizedOf(x), unit: type === "multi_unit" ? "우리 세대" : "",
      structure: ADDS_FLOOR(x.type) && x.structure !== "same" ? x.structure as StructureKey : "", builtYear: ADDS_FLOOR(x.type) && x.year ? String(x.year) : "", ov: { structure: "", residual: "" }, usage: "" })),
    zones: w.zones.map((z) => ({ zone: z, note: "", exceptionApplies: false })),
    nfHousing: nf, nfSince: w.nfSince, detachedMax: "", road: w.road === "ok" ? "4" : w.road === "narrow" ? "2.5" : "",
    landRight: w.landRight, unpaid: w.unpaid, unpaidAmount: w.unpaidAmount ? String(w.unpaidAmount) : "",
    priorCount: String(w.priorCount), priorPaid: String(w.priorPaid), unitIncrease: w.items.some((x) => x.type === "split_units"), asOfDate: "",
    stdMode: w.stdMode === "official" && w.official > 0 ? "official" : "computed", official: w.official ? String(w.official) : "", officialYear: "",
    idx: buildingIdx(w),
    std: { structure: w.structure, usage: usageOf(w), landPrice: w.landPrice > 0 ? String(Math.round(w.landPrice)) : "", landPriceYear: w.landPrice > 0 && w.landPriceYear ? String(w.landPriceYear) : "",
           builtYear: w.builtYear > 0 ? String(w.builtYear) : "", adjustment: "", adjKeys: [], ov: { structure: "", usage: "", location: "", residual: "" } },
    confirmed: {},
    ordinanceRate: "", smallReduction: "", aggravation: "", requiredSlots: "", costPerSlot: "",
  };
  return { eligibility, estimate, form, eligRes: checkEligibility(eligibility), estRes: estimate ? estimateCase(estimate) : null, added };
}

/* ───────────────── 화면 ───────────────── */
type Found = { candidate: { roadAddr: string; jibunAddr: string; buildingName: string | null }; parcel: Record<string, string | null> };
type LookupRes = { prefill: {
  fields: { key: string; value: unknown }[];
  forms: { mainPurpose: string | null; legalFloorArea: number | null; structure: string | null; useApprovalDate: string | null };
  estimateHints?: { landPricePerSqm: number | null; landPriceYear: number | null };
} };
const VERDICT: Record<string, [string, string, string]> = {
  eligible: ["likely", "가능성 높음", "입력하신 내용으로는 양성화 대상입니다"],
  needs_review: ["check", "확인 필요", "건축사 확인이 필요한 부분이 있습니다"],
  ineligible: ["unlikely", "대상 아님", "입력하신 내용으로는 대상이 아닐 수 있습니다"],
};

export default function Diagnosis() {
  const [w, setW] = useState<W>(EMPTY);
  const [at, setAt] = useState(0);
  const [done, setDone] = useState(false);
  const [restored, setRestored] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [err, setErr] = useState("");
  const [loadingReg, setLoadingReg] = useState(false);
  const [fromEasy, setFromEasy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const set = (p: Partial<W>) => setW((x) => ({ ...x, ...p }));

  useEffect(() => {
    // 1분 자가진단 결과에서 넘어온 경우: 그 답으로 새로 시작 (이전 정밀진단 기록보다 우선)
    let handoff: EasyHandoff | null = null;
    try { const raw = sessionStorage.getItem(EASY_HANDOFF_KEY); if (raw) { sessionStorage.removeItem(EASY_HANDOFF_KEY); handoff = JSON.parse(raw); } } catch { /* 무시 */ }
    if (handoff?.a) {
      const seed = easyToDiagnosis(handoff);
      setW({ ...EMPTY, building: seed.building, completed: seed.completed, priorCount: seed.priorCount,
        items: seed.items.map(({ type, area, structure, year }) => ({ ...newItem(type), ...(area != null ? { area } : {}), ...(structure ? { structure } : {}), ...(year ? { year } : {}) })) });
      setAt(0); setDone(false); setFromEasy(true);
      if (seed.place) void lookupPlace(seed.place.parcel, seed.place.roadAddr, seed.place.jibunAddr);
    } else {
      try { const raw = sessionStorage.getItem(STORE); if (raw) { const v = JSON.parse(raw); setW({ ...EMPTY, ...v.w }); setAt(v.at ?? 0); setDone(!!v.done); } } catch { /* 처음부터 */ }
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (restored) try { sessionStorage.setItem(STORE, JSON.stringify({ w, at, done })); } catch { /* 무시 */ } }, [restored, w, at, done]);

  const go = (n: number) => { setAt(n); setDone(false); top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const step: Step = STEPS[at]!;
  const r = useMemo(() => (done && w.building ? compute(w) : null), [done, w]);

  async function search(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (!cleanAddressQuery(q)) { setFound([]); return; }
    setSearching(true); setFound(null);
    try { setFound(await api<Found[]>(`/api/address?q=${encodeURIComponent(q.trim())}`)); } catch (x) { setErr((x as Error).message); } finally { setSearching(false); }
  }
  function pick(f: Found) {
    setFound(null);
    return lookupPlace(f.parcel, f.candidate.roadAddr, f.candidate.jibunAddr);
  }
  async function lookupPlace(parcel: Record<string, string | null>, roadAddr: string, jibunAddr: string) {
    set({ parcel, roadAddr, jibunAddr }); setLoadingReg(true);
    try {
      const res = await api<LookupRes>("/api/lookup", { body: { parcel } });
      const field = (k: string) => res.prefill.fields.find((x) => x.key === k)?.value;
      const t = field("buildingType"); const main = res.prefill.forms.mainPurpose;
      const building: Building | null = t === "multi_unit" ? "villa" : t === "detached" ? (usageFromRegister(main) === "farm_house" ? "farm_house" : "detached") : t === "multi_household" ? "multi_household" : main && /근린생활/.test(main) ? "ngs_building" : null;
      const total = Number(field("totalFloorArea") ?? res.prefill.forms.legalFloorArea ?? 0) || 0;
      const resi = Number(field("residentialFloorArea") ?? 0) || 0;
      const units = field("unitExclusiveAreas") as { area: number }[] | undefined;
      const zones = (Array.isArray(field("zones")) ? field("zones") : []) as ExclusionZone[];
      const struct = structureFromRegister(res.prefill.forms.structure);
      const approval = Number((res.prefill.forms.useApprovalDate ?? "").slice(0, 4)) || 0;
      const lp = res.prefill.estimateHints?.landPricePerSqm ?? 0;
      setW((x) => ({ ...x, mainPurpose: main, building: building ?? x.building,
        structure: struct ?? x.structure, structureText: res.prefill.forms.structure, builtYear: approval || x.builtYear,
        landPrice: lp || x.landPrice, landPriceYear: res.prefill.estimateHints?.landPriceYear ?? null, legalTotal: Math.round(total * 100) / 100 || x.legalTotal,
        allResidential: !resi || Math.abs(resi - total) < 0.5, legalResi: Math.round(resi * 100) / 100, unitLegal: units?.length ? Math.round(units[0]!.area * 100) / 100 : x.unitLegal, zones }));
    } catch { /* 대장 없이 계속 */ } finally { setLoadingReg(false); }
  }

  const canNext = step === "address" ? true : step === "building" ? !!w.building
    : step === "size" ? (w.building === "villa" ? w.unitLegal > 0 : w.legalTotal > 0) : step === "items" ? w.items.some((x) => x.area > 0) : true;
  const next = () => (at + 1 >= STEPS.length ? (setDone(true), top.current?.scrollIntoView({ block: "start" })) : go(at + 1));

  /* ── 결과 ── */
  if (done && r) {
    const v = VERDICT[r.eligRes.verdict] ?? VERDICT.needs_review!;
    const e = r.estRes;
    const typeLabel = BUILDINGS.find(([k]) => k === w.building)?.[1] ?? "";
    const summary = w.items.filter((x) => x.area > 0).map((x) => `${V_LABEL[x.type]} ${x.area}㎡`).join(", ");
    const costShown = e && r.eligRes.verdict !== "ineligible";
    const sendText = shareText([
      "[양성화 정밀진단 결과]",
      w.roadAddr && `주소: ${w.roadAddr}`,
      typeLabel && `건물: ${typeLabel}`,
      `판정: ${v[1]} — ${v[2]}`,
      summary && `위반: ${summary}`,
      costShown && `예상 부담금: ${manwon(e.total)} (과태료 ${manwon(e.fine.total)}, 취득세 등 ${manwon(e.tax.total)}${e.parking.cost ? `, 주차장 ${manwon(e.parking.cost)}` : ""})`,
      costShown && "건축사 보수는 별도입니다.",
      "※ 입력한 내용으로 계산한 참고용 결과입니다. 최종 금액은 현장조사와 시·군·구청 고지로 정해집니다.",
      `직접 해 보기: ${shareLink("/diagnosis")}`,
    ]);
    return (
      <div className="quiz" ref={top}>
        <PrintHead kind="정밀진단" />
        <div className={`verdict ${v[0]}`} role="status">
          <div className="head"><span className="badge">{v[1]}</span><span className="small muted">정밀진단</span></div>
          <h2>{v[2]}</h2>
          <ul className="reasons">
            {[...r.eligRes.findings].sort((a, b) => (a.verdict === "ineligible" ? -1 : a.verdict === "needs_review" ? 0 : 1) - (b.verdict === "ineligible" ? -1 : b.verdict === "needs_review" ? 0 : 1))
              .map((f, k) => <li key={k} className={f.verdict === "ineligible" ? "no" : f.verdict === "needs_review" ? "check" : "ok"}>{f.message}</li>)}
          </ul>
        </div>

        <section className="card">
          <h2>예상 부담금</h2>
          {e && r.eligRes.verdict !== "ineligible" ? (<>
            <p className="money">{won(e.total)}</p>
            <p className="money-sub">과태료 {won(e.fine.total)} · 취득세 등 {won(e.tax.total)}{e.parking.cost ? ` · 주차장 ${won(e.parking.cost)}` : ""}{e.unpaidPenalties ? ` · 체납 ${won(e.unpaidPenalties)}` : ""}</p>
            {e.fine.total === 0 && w.priorCount > 0 && <div className="note ok" style={{ marginTop: 10 }}>이미 낸 이행강제금이 과태료(1회분의 5배)보다 많거나 같아 <strong>과태료는 0원</strong>입니다.</div>}

          </>) : r.eligRes.verdict === "ineligible" ? (
            <p className="sub" style={{ margin: 0 }}>이번 특별법 대상이 아니면 특별법의 과태료 계산은 적용되지 않습니다. 일반 건축법 절차(추인 허가, 원상복구, 이행강제금) 중 맞는 방법을 상담 때 건축사가 안내해 드립니다.</p>
          ) : <p className="sub" style={{ margin: 0 }}>위반 부분 넓이를 넣으면 금액을 계산합니다.</p>}
          {r.eligRes.conditions.length > 0 && (<>
            <h3 style={{ marginTop: 16 }}>승인 때 갖춰야 할 것</h3>
            <ul>{r.eligRes.conditions.map((c, k) => <li key={k}>{c}</li>)}</ul>
          </>)}
          <p className="small muted" style={{ marginTop: 12 }}>건축사 계산기와 같은 방식으로 계산한 참고 금액입니다. 최종 금액은 현장조사와 시·군·구청 고지로 정해집니다.</p>
        </section>

        {e && r.eligRes.verdict !== "ineligible" && <CalcBasis est={e} />}

        {r.eligRes.verdict !== "ineligible" && (() => {
          const its = w.items.filter((x) => x.area > 0);
          const first = its[0];
          const viol = first ? `${SHORT_VIOLATION[first.type]} ${first.area.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}㎡${its.length > 1 ? ` 외 ${its.length - 1}건` : ""}` : "위반 부분";
          const villa = w.building === "villa";
          const a = villa ? w.unitLegal : w.legalTotal;
          return <LedgerAfter kind={villa ? "collective" : "general"} address={w.jibunAddr || w.roadAddr || "우리 집 주소"}
            use={(w.mainPurpose && /주택|근린생활/.test(w.mainPurpose) ? w.mainPurpose : null) || typeLabel || "주택"} area={a > 0 ? `${a.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}㎡` : "-"} violation={viol} />;
        })()}

        <ResultShare title="양성화 정밀진단 결과" text={sendText} />

        <ApplyForm prefill={{
          parcel: w.parcel, address: w.roadAddr ? siteAddress(w.roadAddr, w.jibunAddr).slice(0, 200) : "",
          buildingType: w.building === "villa" ? "multi_unit" : DETACHED(w.building) ? "detached" : "multi_household",
          violationSummary: `[정밀진단] ${typeLabel} · ${summary}`.slice(0, 500), estViolationArea: Math.round(r.added * 100) / 100, completedByCutoff: w.completed,
          selfCheck: { eligibility: r.eligibility, ...(r.estimate ? { estimate: r.estimate } : {}), form: r.form },
        }} />

        <div className="nav">
          <button className="btn line" onClick={() => go(STEPS.indexOf("items"))}>위반 항목 고치기</button>
          <button className="btn line" onClick={() => { setW(EMPTY); setQ(""); setFromEasy(false); go(0); }}>처음부터 다시</button>
        </div>
      </div>
    );
  }

  /* ── 질문 ── */
  const pct = Math.round((at / STEPS.length) * 100);
  return (
    <div className="quiz" ref={top}>
      <div className="bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <div className="count"><span>{at + 1} / {STEPS.length}</span><span>정밀진단</span></div>
      {fromEasy && <div className="note info">1분 자가진단 답을 불러왔습니다. 단계마다 확인하고, 위반 넓이는 대략 넣어 둔 값이니 정확한 값으로 고쳐 주세요.</div>}

      {step === "address" && (<>
        <h1>건물 주소를 찾아 주세요</h1>
        <p className="help">건축물대장에서 건물 종류와 면적을 불러와 다음 질문에 미리 채워 둡니다. 몰라도 넘어갈 수 있습니다.</p>
        <form onSubmit={search} className="addr-search">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 연남동 373-20, 연남로 4" aria-label="주소 검색" />
          <button className="btn" disabled={searching || q.trim().length < 2}>{searching ? "찾는 중…" : "찾기"}</button>
        </form>
        {err && <div className="note bad">{err}</div>}
        {found && (found.length === 0 ? <p className="help">검색 결과가 없습니다. 동 이름과 번지로 찾아 보세요.</p> : (
          <div className="opts">{found.slice(0, 8).map((f, k) => (
            <button key={k} className="opt plain" onClick={() => pick(f)}><span><span className="t">{f.candidate.roadAddr}</span><span className="d">지번 {f.candidate.jibunAddr}{f.candidate.buildingName ? ` · ${f.candidate.buildingName}` : ""}</span></span></button>
          ))}</div>
        ))}
        {w.roadAddr && !found && (<>
          <p className="help">선택한 주소: <strong>{w.roadAddr}</strong>{loadingReg ? " · 건축물대장 불러오는 중…" : w.mainPurpose ? ` · 대장 용도 「${w.mainPurpose}」` : ""}</p>
          {w.parcel?.pnu && <ParcelMap key={w.parcel.pnu} pnu={w.parcel.pnu} address={w.roadAddr} height={240} cad />}
        </>)}
      </>)}

      {step === "building" && (<>
        <h1>어떤 건물인가요?</h1>
        <p className="help">종류에 따라 대상 면적 기준이 다릅니다.{w.mainPurpose ? ` 건축물대장에는 「${w.mainPurpose}」로 되어 있습니다.` : ""}</p>
        {w.mainPurpose && !/주택|근린생활/.test(w.mainPurpose) && (
          <div className="note warn">건축물대장 주용도가 「{w.mainPurpose}」입니다. 이번 특별법은 주택과 집으로 쓰는 근린생활시설만 대상입니다. 주소를 맞게 골랐는지 확인해 주세요.</div>
        )}
        <Cards value={w.building} onChange={(b) => set({ building: b })} options={BUILDINGS} pictos />
      </>)}

      {step === "size" && (w.building === "villa" ? (<>
        <h1>우리 세대의 전용면적은요?</h1>
        <p className="help">건축물대장(전유부)이나 등기부의 전용면적입니다. 위반으로 늘어난 넓이는 다음 단계에서 따로 넣습니다. 세대 전용면적이 85㎡ 이하여야 대상입니다.</p>
        <Knob value={w.unitLegal} onChange={(v) => set({ unitLegal: v })} max={150} step={0.5} unit="㎡" chips={[40, 50, 60, 85]} big={(v) => `약 ${(v / 3.3058).toFixed(1)}평`} />
      </>) : (<>
        <h1>건축물대장의 연면적은요?</h1>
        <p className="help">허가받은 넓이(대장상 연면적)입니다. 위반으로 늘어난 넓이는 다음 단계에서 따로 넣습니다. {DETACHED(w.building) ? "단독주택은 165㎡(조례로 최대 330㎡) 이하가 대상입니다." : "다가구·상가주택은 660㎡ 이하가 대상입니다."}</p>
        <Knob value={w.legalTotal} onChange={(v) => set({ legalTotal: v })} max={DETACHED(w.building) ? 400 : 900} step={1} unit="㎡" chips={DETACHED(w.building) ? [66, 100, 132, 165] : [165, 330, 500, 660]} big={(v) => `약 ${(v / 3.3058).toFixed(0)}평`} />
        <div className="toggle-row">
          <button type="button" className={`chip ${w.allResidential ? "on" : ""}`} onClick={() => set({ allResidential: true })}>전부 집으로 씀</button>
          <button type="button" className={`chip ${!w.allResidential ? "on" : ""}`} onClick={() => set({ allResidential: false, legalResi: w.legalResi || Math.round(w.legalTotal * 0.6) })}>일부는 상가·주차장</button>
        </div>
        {!w.allResidential && (<>
          <p className="help" style={{ marginTop: 14 }}>그중 집으로 쓰는 넓이 — 연면적의 절반 이상이어야 대상입니다.</p>
          <Knob value={w.legalResi} onChange={(v) => set({ legalResi: Math.min(v, w.legalTotal || v) })} max={Math.max(10, w.legalTotal)} step={1} unit="㎡" big={(v) => w.legalTotal ? `연면적의 ${Math.round((v / w.legalTotal) * 100)}%` : ""} />
        </>)}
      </>))}

      {step === "items" && (<>
        <h1>위반 부분을 하나씩 넣어 주세요</h1>
        <p className="help">종류를 누르면 항목이 추가됩니다. 같은 종류가 여러 곳이면 여러 번 누르세요.</p>
        <div className="vtype-grid">
          {VTYPES.map(([k, t]) => (
            <button key={k} type="button" className="vtype" onClick={() => set({ items: [...w.items, newItem(k)] })}>
              <Picto name={k} /><span>{t}</span><b>＋</b>
            </button>
          ))}
        </div>
        {w.items.length === 0 && <p className="help" style={{ marginTop: 14 }}>아직 넣은 항목이 없습니다.</p>}
        {w.items.map((x, k) => (
          <div key={x.id} className="item-card">
            <div className="item-head"><strong>{k + 1}. {V_LABEL[x.type]}</strong>
              <button type="button" className="btn link small" onClick={() => set({ items: w.items.filter((y) => y.id !== x.id) })}>빼기</button></div>
            <p className="small muted" style={{ margin: "0 0 6px" }}>{ADDS_FLOOR(x.type) ? "늘어난 넓이" : "용도를 바꾼·나눈 부분의 넓이"}</p>
            <Knob value={x.area} onChange={(v) => set({ items: w.items.map((y) => y.id === x.id ? { ...y, area: v } : y) })} max={x.type === "whole_building" ? 330 : 150} step={0.5} unit="㎡" chips={x.type === "balcony" ? [3, 5, 8, 10] : [10, 20, 33, 50]} big={(v) => `약 ${(v / 3.3058).toFixed(1)}평`} />
            {ADDS_FLOOR(x.type) && (<>
              <p className="small muted" style={{ margin: "12px 0 6px" }}>원래 허가가 필요했나요, 신고로 됐나요?</p>
              <div className="toggle-row">
                {([["permit", "허가 대상"], ["report", "신고 대상"], ["unknown", "모름"]] as [Permit, string][]).map(([p, l]) => (
                  <button key={p} type="button" className={`chip ${x.permit === p ? "on" : ""}`} onClick={() => set({ items: w.items.map((y) => y.id === x.id ? { ...y, permit: p } : y) })}>{l}</button>
                ))}
              </div>
              <p className="small muted" style={{ margin: "6px 0 0" }}>허가 대상은 이행강제금 비율 100%, 신고 대상은 70%로 계산합니다. 모르면 100%로 계산합니다.</p>
            </>)}
            {ADDS_FLOOR(x.type) && (<>
              <p className="small muted" style={{ margin: "12px 0 6px" }}>무엇으로 지었나요? (시가표준액이 달라집니다)</p>
              <StructPick<ItemStruct> value={x.structure} chips={ITEM_STRUCT} onChange={(k) => set({ items: w.items.map((y) => y.id === x.id ? { ...y, structure: k } : y) })}
                sameLabel={`건물과 같음 — ${STRUCTURES[w.structure].label} · 구조지수 ${STRUCTURES[w.structure].index}`} />
              <p className="small muted" style={{ margin: "12px 0 6px" }}>언제 지었나요? 모르면 2023년으로 두세요 (가장 높게 계산됩니다).</p>
              <Knob value={x.year} onChange={(v) => set({ items: w.items.map((y) => y.id === x.id ? { ...y, year: Math.round(v) } : y) })} min={1970} max={2023} unit="년" chips={[2005, 2010, 2015, 2020, 2023]} />
            </>)}
            <label className="check-line"><input type="checkbox" checked={x.penalized} onChange={(e) => set({ items: w.items.map((y) => y.id === x.id ? { ...y, penalized: e.target.checked } : y) })} /> 이 부분 때문에 이행강제금 고지서를 받은 적이 있음</label>
          </div>
        ))}
      </>)}

      {step === "completed" && (<>
        <h1>2023년 12월 31일 전에 지금 모습이었나요?</h1>
        <p className="help">그 이후에 짓거나 고친 부분은 대상이 아닙니다. 항공사진·로드뷰 촬영일, 전입·임대 기록으로 증명합니다.</p>
        <Cards value={w.completed} onChange={(c) => set({ completed: c })} options={[["yes", "네, 그 전부터"], ["no", "아니요, 2024년 이후"], ["unknown", "잘 모르겠음"]]} />
        {(w.building === "ngs_building" || w.items.some((x) => x.type === "ngs_housing")) && (<>
          <p className="help" style={{ marginTop: 18 }}>상가 부분을 집으로 쓰기 시작한 것도 그 전부터인가요?</p>
          <Cards value={w.nfSince} onChange={(c) => set({ nfSince: c })} options={[["yes", "네"], ["no", "아니요"], ["unknown", "잘 모르겠음"]]} />
        </>)}
      </>)}

      {step === "history" && (<>
        <h1>이행강제금을 몇 번 냈나요?</h1>
        <p className="help">이미 낸 이행강제금은 과태료(1회분의 5배)에서 빠집니다. 고지서나 시·군·구청 납부 내역을 보면 정확합니다.</p>
        <Knob value={w.priorCount} onChange={(v) => set({ priorCount: v, ...(v === 0 ? { priorPaid: 0 } : {}) })} max={10} unit="번" chips={[0, 1, 2, 3, 5]} />
        {w.priorCount > 0 && (<>
          <p className="help" style={{ marginTop: 16 }}>지금까지 낸 금액을 모두 더하면요?</p>
          <Knob value={w.priorPaid} onChange={(v) => set({ priorPaid: v })} max={50_000_000} step={100_000} unit="원" chips={[1_000_000, 3_000_000, 5_000_000, 10_000_000]} big={manwon} />
          {!w.items.some((x) => x.penalized) && <p className="small muted" style={{ marginTop: 8 }}>위반 항목에서 고지서를 받은 부분을 고르지 않아, 모든 항목에 대해 낸 것으로 계산합니다.</p>}
        </>)}
        <p className="help" style={{ marginTop: 16 }}>아직 안 낸(체납) 이행강제금이 있나요? 승인 전에 모두 내야 합니다.</p>
        <div className="toggle-row">
          {([["no", "없음"], ["yes", "있음"], ["unknown", "모름"]] as [YNU, string][]).map(([k, l]) => <button key={k} type="button" className={`chip ${w.unpaid === k ? "on" : ""}`} onClick={() => set({ unpaid: k })}>{l}</button>)}
        </div>
        {w.unpaid === "yes" && <div style={{ marginTop: 12 }}><Knob value={w.unpaidAmount} onChange={(v) => set({ unpaidAmount: v })} max={50_000_000} step={100_000} unit="원" big={manwon} /></div>}
      </>)}

      {step === "site" && (<>
        <h1>땅과 길 조건을 확인합니다</h1>
        <p className="help">대지 사용 권리</p>
        <Cards value={w.landRight} onChange={(v) => set({ landRight: v })} options={[["owned", "내 땅 (건물과 땅 주인이 같음)"], ["consent", "땅 주인 동의를 받을 수 있음"], ["none", "땅 주인 동의를 받기 어려움"], ["unknown", "잘 모르겠음"]]} />
        <p className="help" style={{ marginTop: 18 }}>건물 앞 길의 너비</p>
        <div className="toggle-row">
          {([["ok", "4m 이상"], ["narrow", "4m 미만 (좁은 골목)"], ["unknown", "모름"]] as [W["road"], string][]).map(([k, l]) => <button key={k} type="button" className={`chip ${w.road === k ? "on" : ""}`} onClick={() => set({ road: k })}>{l}</button>)}
        </div>
        <p className="help" style={{ marginTop: 18 }}>해당하는 구역이 있으면 고르세요{w.parcel ? " (토지 정보에서 찾은 것은 미리 골라 두었습니다)" : ""}</p>
        <div className="toggle-row">
          {ZONES.map(([z, l]) => <button key={z} type="button" className={`chip ${w.zones.includes(z) ? "on" : ""}`} onClick={() => set({ zones: w.zones.includes(z) ? w.zones.filter((y) => y !== z) : [...w.zones, z] })}>{l}</button>)}
        </div>
      </>)}

      {step === "value" && (<>
        <h1>시가표준액을 계산합니다</h1>
        <p className="help">이행강제금·과태료·취득세가 모두 이 값으로 정해집니다. 시·군·구청과 같은 방식(건물신축가격기준액 × 구조 × 용도 × 위치 × 잔가율)으로 계산합니다.{w.parcel ? " 건축물대장과 토지 정보에서 불러온 값을 넣어 두었습니다." : ""}</p>
        {w.stdMode === "computed" ? (<>
          <p className="help" style={{ marginBottom: 8 }}>건물 구조{w.structureText ? ` — 대장: 「${w.structureText}」` : ""}</p>
          <StructPick<StructureKey> value={w.structure} chips={MAIN_STRUCT.map(([k, l]) => [k, l] as [StructureKey, string])} onChange={(k) => set({ structure: k })} />
          <p className="help" style={{ margin: "18px 0 8px" }}>사용승인(준공) 연도</p>
          <Knob value={w.builtYear} onChange={(v) => set({ builtYear: Math.round(v) })} min={1950} max={KST_YEAR()} unit="년" chips={[1990, 2000, 2010, 2020]} />
          <p className="help" style={{ margin: "18px 0 8px" }}>땅의 ㎡당 개별공시지가{w.landPriceYear ? ` (${w.landPriceYear}년 공시)` : ""} — 위치지수를 정합니다</p>
          <Knob value={w.landPrice} onChange={(v) => set({ landPrice: v })} max={30_000_000} step={10_000} unit="원/㎡" chips={[1_000_000, 3_000_000, 5_000_000, 8_000_000]} big={(v) => `${manwon(v)} · 위치지수 ${locationIndex(v).index}`} />
          {(() => {
            const sv = stdValuePerSqm({ mode: "computed", structure: w.structure, usage: usageOf(w), landPricePerSqm: w.landPrice || null, builtYear: w.builtYear || null },
              new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()));
            return <div className="note info" style={{ marginTop: 14 }}>건물 1㎡당 시가표준액 약 <strong>{won(sv.perSqm)}</strong><div className="small muted" style={{ marginTop: 4 }}>{sv.line.formula}</div></div>;
          })()}
          <button type="button" className="btn link small" style={{ marginTop: 10 }} onClick={() => set({ stdMode: "official" })}>고지서·위택스의 시가표준액을 직접 넣을게요</button>
        </>) : (<>
          <p className="help">재산세 고지서나 위택스 「건축물 시가표준액」의 1㎡당 금액입니다.</p>
          <Knob value={w.official} onChange={(v) => set({ official: v })} max={3_000_000} step={10_000} unit="원/㎡" chips={[400_000, 600_000, 800_000, 1_000_000]} big={manwon} />
          <button type="button" className="btn link small" style={{ marginTop: 10 }} onClick={() => set({ stdMode: "computed" })}>모름 — 건물 정보로 계산할게요</button>
        </>)}
      </>)}

      <div className="nav ask">
        <button className="btn line" disabled={at === 0} onClick={() => go(at - 1)}>이전</button>
        {at + 1 >= STEPS.length
          ? <button className="btn" onClick={next}>결과 보기</button>
          : <button className="btn" disabled={!canNext} onClick={next}>{step === "address" && !w.roadAddr ? "주소 없이 계속" : "다음"}</button>}
      </div>
      <p className="why">1분 자가진단보다 자세한 버전입니다. 더 간단히 보려면 <Link href="/check">1분 자가진단</Link>.</p>
    </div>
  );
}
