"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  areaLabel, createsFloor, easyCheck, isDetached, VIOLATION_LABEL,
  type EasyAnswers, type EasyArea, type EasyBuilding, type EasyBuilt, type EasyPaid, type EasyPartStruct, type EasySize, type EasyViolation, type YNU,
} from "@/domain/easyCheck";
import CalcBasis from "../_components/CalcBasis";
import ApplyForm from "../_components/ApplyForm";
import ParcelMap from "../_components/ParcelMap";
import { api } from "../_components/api";
import { cleanAddressQuery } from "@/addressQuery";
import { STRUCTURES, structureFromRegister, usageFromRegister, type StructureKey } from "@/domain/stdValueTables";
import { EASY_HANDOFF_KEY, type EasyHandoff } from "@/domain/easyToDiagnosis";
import { Picto } from "../_components/Pictos";
import { PrintHead, ResultShare, shareLink, shareText } from "../_components/ResultShare";
import { LedgerAfter, SHORT_VIOLATION } from "../_components/Ledger";
import { josa } from "@/josa";

type StepId = "address" | "violations" | "building" | "completed" | "size" | "half" | "area" | "structure" | "built" | "paid";

/** 주소 검색 결과 한 줄 (/api/address) */
type Found = { candidate: { roadAddr: string; jibunAddr: string; buildingName: string | null }; parcel: Record<string, string | null> };
/** 건축물대장·토지 자동 조회 결과에서 민원인 화면에 쓰는 것만 */
type Reg = {
  parcel: Record<string, string | null>; roadAddr: string; jibunAddr: string;
  status: "loading" | "ok" | "failed";
  building: EasyBuilding | null; mainPurpose: string | null; floorArea: number | null;
  useApprovalDate: string | null; zones: string[];
  /** 대장 조회는 됐는데 이 지번에 건축물대장이 없음 → 건물 전체가 무허가일 수 있음 */
  noRegister: boolean;
  /** 대장 주용도가 특별법 대상이 아닌 공동주택 */
  registeredAs: "apartment" | "row_house" | null;
  /** 시가표준액 계산용: 대장 구조, ㎡당 개별공시지가 */
  structure?: StructureKey | null; landPrice?: number | null;
};
type LookupRes = {
  prefill: {
    fields: { key: string; value: unknown }[];
    forms: { mainPurpose: string | null; legalFloorArea: number | null; useApprovalDate: string | null; structure?: string | null };
    estimateHints?: { landPricePerSqm: number | null };
  };
  sources: Record<string, { status: string }>;
};
const ZONE_LABEL: Record<string, string> = {
  greenbelt: "개발제한구역", road_side_zone: "접도구역", protected_forest: "보전산지", military_protection: "군사시설 보호구역",
  urban_development_zone: "도시개발구역", redevelopment_zone: "정비구역(재개발·재건축 등)",
};
const fmtDate = (d: string | null) => (d && /^\d{8}$/.test(d) ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}` : d);

const BUILDINGS: { v: EasyBuilding; t: string; d: string }[] = [
  { v: "villa", t: "빌라 (다세대주택)", d: "호수마다 따로 등기된 3~4층 공동주택" },
  { v: "detached", t: "단독주택", d: "한 가구가 사는 주택" },
  { v: "farm_house", t: "농어가주택", d: "농사·어업을 전업으로 하는 집 (단독주택과 기준 같음, 시가표준액 지수 0.87)" },
  { v: "multi_household", t: "다가구주택 (원룸 건물)", d: "여러 가구가 살지만 건물 전체가 한 사람 소유" },
  { v: "ngs_building", t: "상가주택·근생 건물", d: "1층 상가 등 근린생활시설로 허가받은 건물" },
  { v: "unknown", t: "잘 모르겠어요", d: "건축물대장으로 확인해 드립니다" },
];

const SIZES: Record<EasyBuilding, { v: EasySize; t: string; d?: string }[]> = {
  villa: [
    { v: "s60", t: "60㎡ 이하", d: "약 18평 이하" },
    { v: "s85", t: "60㎡ 넘고 85㎡ 이하", d: "약 18~25평" },
    { v: "over", t: "85㎡ 넘음", d: "약 25평 넘음" },
    { v: "unknown", t: "잘 모르겠어요" },
  ],
  detached: [
    { v: "s165", t: "165㎡ 이하", d: "약 50평 이하" },
    { v: "s330", t: "165㎡ 넘고 330㎡ 이하", d: "약 50~100평" },
    { v: "over", t: "330㎡ 넘음", d: "약 100평 넘음" },
    { v: "unknown", t: "잘 모르겠어요" },
  ],
  farm_house: [
    { v: "s165", t: "165㎡ 이하", d: "약 50평 이하" },
    { v: "s330", t: "165㎡ 넘고 330㎡ 이하", d: "약 50~100평" },
    { v: "over", t: "330㎡ 넘음", d: "약 100평 넘음" },
    { v: "unknown", t: "잘 모르겠어요" },
  ],
  multi_household: [
    { v: "s660", t: "660㎡ 이하", d: "약 200평 이하" },
    { v: "over", t: "660㎡ 넘음", d: "약 200평 넘음" },
    { v: "unknown", t: "잘 모르겠어요" },
  ],
  ngs_building: [
    { v: "s660", t: "660㎡ 이하", d: "약 200평 이하" },
    { v: "over", t: "660㎡ 넘음", d: "약 200평 넘음" },
    { v: "unknown", t: "잘 모르겠어요" },
  ],
  unknown: [],
};

const AREAS: { v: EasyArea; t: string; d?: string }[] = [
  { v: "a10", t: "10㎡ 이하", d: "약 3평 이하 · 창고나 베란다 한 칸 정도" },
  { v: "a20", t: "10~20㎡", d: "약 3~6평 · 작은 방 하나 정도" },
  { v: "a33", t: "20~33㎡", d: "약 6~10평 · 방 두 개 정도" },
  { v: "a66", t: "33~66㎡", d: "약 10~20평 · 한 층의 일부" },
  { v: "a100", t: "66~100㎡", d: "약 20~30평" },
  { v: "a165", t: "100~165㎡", d: "약 30~50평 · 건물 전체·별채" },
  { v: "a330", t: "165~330㎡", d: "약 50~100평 · 건물 전체·별채" },
  { v: "unknown", t: "잘 모르겠어요", d: "금액은 상담 때 알려 드립니다" },
];

/**
 * 늘린 부분의 구조. 계산은 과세 분류(훈령 제417호 별표 4 구조지수)로 하고,
 * 신고서에는 건축물대장 구조 이름으로 바뀌어 들어갑니다 (예: 조립식 판넬 → 경량철골구조).
 */
const PS = (v: Exclude<EasyPartStruct, "same" | "unknown">, t: string, d: string) =>
  ({ v, t, d: `${d}${d ? " · " : ""}구조지수 ${STRUCTURES[v].index}` });
const BUILTS: { v: EasyBuilt; t: string; d: string }[] = [
  { v: "recent", t: "2021~2023년", d: "지은 지 얼마 안 됨" },
  { v: "mid", t: "2016~2020년", d: "" },
  { v: "old", t: "2015년이나 그 전", d: "10년 넘음" },
  { v: "unknown", t: "잘 모르겠어요", d: "가장 넓은 범위로 계산합니다" },
];
/** 사용승인일(YYYYMMDD 등)에서 연도만 */
const approvalYear = (d: string | null | undefined): number | null => { const y = Number((d ?? "").slice(0, 4)); return y >= 1900 && y <= 2100 ? y : null; };
const PART_STRUCTS: { v: EasyPartStruct; t: string; d: string }[] = [
  { v: "same", t: "건물과 같은 재료로 이어 지음", d: "콘크리트·벽돌 건물에 같은 방식으로 늘림" },
  PS("rc", "철근콘크리트", "콘크리트를 부어 만든 기둥·슬래브"),
  PS("src", "철골철근콘크리트", "철골 기둥을 콘크리트로 감싼 구조"),
  PS("steel", "철골 (일반철골)", "H빔 같은 굵은 철골 기둥·보"),
  PS("light_steel", "경량철골", "얇은 철골에 칼라강판 등"),
  PS("panel", "샌드위치 판넬·조립식", "옥탑·창고에 많음"),
  PS("container", "컨테이너", "컨테이너를 놓거나 이어 붙임"),
  PS("steel_house", "스틸하우스", "얇은 강판 골조로 지은 집"),
  PS("pipe", "파이프 (철파이프)", "쇠파이프 골조에 지붕·벽"),
  PS("brick", "붉은 벽돌 (연와조)", ""),
  PS("cement_brick", "시멘트 벽돌", "회색 벽돌, 오래된 주택에 많음"),
  PS("block", "시멘트 블록", "구멍 뚫린 회색 블록"),
  PS("wood", "나무 (목조)", ""),
  PS("log", "통나무", "통나무를 쌓아 지음"),
  { v: "unknown", t: "잘 모르겠어요", d: "낮은 쪽은 샌드위치 판넬, 높은 쪽은 건물과 같은 구조로 계산합니다" },
];

const PAID: { v: EasyPaid; t: string }[] = [
  { v: "never", t: "낸 적 없어요" }, { v: "1", t: "1번" }, { v: "2", t: "2번" }, { v: "3", t: "3번" },
  { v: "4", t: "4번" }, { v: "5plus", t: "5번 이상" }, { v: "unknown", t: "잘 모르겠어요" },
];

const VIOLATIONS: EasyViolation[] = ["rooftop", "balcony", "piloti", "whole_building", "split_units", "ngs_housing", "unknown"];

/** 진행 표시는 항상 10단계 기준 (건너뛰는 질문이 있어도 전체 수가 바뀌지 않게) */
const ALL_STEPS: StepId[] = ["address", "violations", "building", "completed", "size", "half", "area", "structure", "built", "paid"];
const STORE = "easy-check-v1";
/** Next.js 라우터가 history.state에 넣어 둔 값을 지우지 않고 우리 위치만 더함 (지우면 뒤로가기 때 페이지를 새로 불러옴) */
const keep = (st: { easy: number; done: boolean }) => history.replaceState({ ...history.state, ...st }, "");
type Saved = { a: EasyAnswers; answered: StepId[]; i: number; done: boolean; reg: Reg | null; ready: string[] };

function stepsFor(x: EasyAnswers): StepId[] {
  const ngs = x.building === "ngs_building" || x.violations.includes("ngs_housing");
  // 바닥면적이 늘어난 위반이면 그 부분을 무엇으로 지었는지 물음 (구조지수 → 시가표준액 → 이행강제금)
  const floor = x.violations.some(createsFloor);
  return ["address", "violations", "building", "completed", ...(x.building !== "unknown" ? ["size" as const] : []), ...(ngs ? ["half" as const] : []), "area", ...(floor ? ["structure" as const, "built" as const] : []), "paid"];
}

function Opt({ on, onClick, t, d, picto }: { on: boolean; onClick: () => void; t: string; d?: string; picto?: Parameters<typeof Picto>[0]["name"] }) {
  return (
    <button type="button" className={`opt ${picto ? "" : "plain"}`} aria-pressed={on} onClick={onClick}>
      {picto && <Picto name={picto} />}
      <span><span className="t">{t}</span>{d && <span className="d">{d}</span>}</span>
    </button>
  );
}

const EMPTY: EasyAnswers = { violations: [], building: "unknown", completed: "unknown", size: "unknown", residentialHalf: "unknown", area: "unknown", paid: "unknown" };
const VERDICT_TEXT = {
  likely: { badge: "가능성 높음", title: "이번 특별법으로 양성화할 수 있을 가능성이 높습니다" },
  check: { badge: "확인 필요", title: "몇 가지만 확인하면 판단할 수 있습니다" },
  unlikely: { badge: "대상 아님", title: "지금 답하신 내용으로는 대상이 아닐 수 있습니다" },
} as const;

const manwon = (n: number, dir: "down" | "up") => {
  if (n <= 0) return "0원";
  if (n < 10_000) return "1만 원 미만";
  const m = dir === "down" ? Math.floor(n / 10_000) : Math.ceil(n / 10_000);
  return `${m.toLocaleString("ko-KR")}만 원`;
};
const range = (r: { low: number; high: number }) =>
  r.low === r.high ? `약 ${manwon(r.low, "up")}` : `약 ${manwon(r.low, "down")} ~ ${manwon(r.high, "up")}`;

export default function EasyCheck() {
  const [a, setA] = useState<EasyAnswers>(EMPTY);
  const [answered, setAnswered] = useState<Set<StepId>>(new Set());
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState("");
  const [reg, setReg] = useState<Reg | null>(null);
  const [ready, setReady] = useState<Set<string>>(new Set());
  const [restored, setRestored] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  /** 이 화면에서 쌓은 브라우저 기록 수 (이전 버튼이 기록과 같이 움직이도록) */
  const depth = useRef(0);

  // 새로고침해도 이어서: 같은 탭 안에서만 보관 (sessionStorage), 상담 신청 전에는 서버로 보내지 않음
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE);
      if (raw) {
        const v = JSON.parse(raw) as Saved;
        setA({ ...EMPTY, ...v.a }); setAnswered(new Set(v.answered)); setI(v.i); setDone(v.done);
        setReg(v.reg && v.reg.status === "loading" ? { ...v.reg, status: "failed" } : v.reg);
        setReady(new Set(v.ready));
        // 이 기록 칸에 적힌 위치가 있으면 그게 맞음 (뒤로가기 직후의 새로고침 등)
        const here = history.state as { easy?: number; done?: boolean } | null;
        if (here?.easy != null) { setI(here.easy); setDone(!!here.done); } else keep({ easy: v.i, done: v.done });
      } else keep({ easy: 0, done: false });
    } catch { /* 저장소를 못 쓰는 브라우저는 그냥 처음부터 */ }
    setRestored(true);
    // 주소를 고르기 전에 지도 라이브러리를 미리 받아 둠
    const warm = window.setTimeout(() => { void import("leaflet"); }, 1500);
    // 브라우저 뒤로가기 = 이전 질문
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { easy?: number; done?: boolean } | null;
      if (st?.easy == null) return;
      depth.current = Math.max(0, depth.current - 1);
      setI(st.easy); setDone(!!st.done);
    };
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("popstate", onPop); window.clearTimeout(warm); };
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      const v: Saved = { a, answered: [...answered], i, done, reg, ready: [...ready] };
      sessionStorage.setItem(STORE, JSON.stringify(v));
    } catch { /* 저장 실패는 무시 */ }
  }, [restored, a, answered, i, done, reg, ready]);

  const answeredRef = useRef(answered);
  answeredRef.current = answered;
  const steps = useMemo(() => stepsFor(a), [a]);
  const step = steps[Math.min(i, steps.length - 1)]!;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const result = useMemo(() => (done ? easyCheck({ ...a, registeredAs: reg?.registeredAs ?? null,
    register: reg?.status === "ok" ? { mainPurpose: reg.mainPurpose, floorArea: reg.floorArea } : null, std: reg?.landPrice ? { structure: reg.structure ?? null, landPricePerSqm: reg.landPrice, builtYear: approvalYear(reg.useApprovalDate) } : null }, today) : null), [done, a, today, reg?.registeredAs, reg?.landPrice, reg?.structure, reg?.useApprovalDate, reg?.status, reg?.mainPurpose, reg?.floorArea]);

  const scrollTop = () => top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  const nav = (ni: number, nd: boolean) => {
    setI(ni); setDone(nd);
    history.pushState({ ...history.state, easy: ni, done: nd }, "");
    depth.current += 1;
    scrollTop();
  };
  const goTo = (ns: StepId[], from: StepId) => {
    const at = ns.indexOf(from);
    if (at + 1 >= ns.length) nav(at, true); else nav(at + 1, false);
  };
  const back = () => {
    if (depth.current > 0) history.back();
    else { const ni = done ? i : Math.max(0, i - 1); setI(ni); setDone(false); keep({ easy: ni, done: false }); scrollTop(); }
  };
  const restart = () => {
    setA(EMPTY); setAnswered(new Set()); setReg(null); setQ(""); setFound(null); setReady(new Set());
    try { sessionStorage.removeItem(STORE); } catch { /* 무시 */ }
    nav(0, false);
  };
  const next = () => goTo(steps, step);
  const choose = <K extends keyof EasyAnswers>(id: StepId, k: K, v: EasyAnswers[K]) => {
    const na: EasyAnswers = { ...a, [k]: v, ...(k === "building" && v !== a.building ? { size: "unknown" as EasySize } : {}) };
    setA(na);
    setAnswered((s) => {
      const n = new Set(s).add(id);
      if (k === "building" && v !== a.building) n.delete("size");
      return n;
    });
    // 한 개만 고르는 질문은 선택을 잠깐 보여 준 뒤 다음으로
    window.setTimeout(() => goTo(stepsFor(na), id), 180);
  };
  const toggleViolation = (v: EasyViolation) => {
    setA((x) => {
      // '잘 모르겠음'은 다른 선택과 같이 고를 수 있음 (= 고른 것 말고 더 있을 수 있음)
      const violations = x.violations.includes(v) ? x.violations.filter((y) => y !== v) : [...x.violations, v];
      // 건물 전체 전용 넓이 구간을 골랐다가 '건물 전체'를 빼면 넓이를 다시 묻도록
      const bigArea = x.area === "a165" || x.area === "a330";
      return { ...x, violations, ...(bigArea && !violations.includes("whole_building") ? { area: "unknown" as EasyArea } : {}) };
    });
  };

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setSearchErr("");
    if (!cleanAddressQuery(q)) { setFound([]); return; }
    setSearching(true); setFound(null);
    try { setFound(await api<Found[]>(`/api/address?q=${encodeURIComponent(q.trim())}`)); }
    catch (err) { setSearchErr((err as Error).message); }
    finally { setSearching(false); }
  }

  /** 주소를 고르면 건축물대장을 불러와 건물 종류를 미리 골라 둠. 조회가 실패해도 주소는 그대로 접수에 씀 */
  async function pick(f: Found) {
    const base: Reg = { parcel: f.parcel, roadAddr: f.candidate.roadAddr, jibunAddr: f.candidate.jibunAddr, status: "loading",
      building: null, mainPurpose: null, floorArea: null, useApprovalDate: null, zones: [], noRegister: false, registeredAs: null };
    setReg(base); setFound(null);
    setAnswered((s) => new Set(s).add("address"));
    // 다음으로 바로 넘기지 않고 지도에서 건물이 맞는지 확인하게 함
    try {
      const r = await api<LookupRes>("/api/lookup", { body: { parcel: f.parcel } });
      const field = (k: string) => r.prefill.fields.find((x) => x.key === k)?.value;
      const t = field("buildingType");
      const main = r.prefill.forms.mainPurpose;
      const building: EasyBuilding | null =
        t === "multi_unit" ? "villa" : t === "detached" ? (usageFromRegister(main) === "farm_house" ? "farm_house" : "detached") : t === "multi_household" ? "multi_household"
          : main && /근린생활/.test(main) ? "ngs_building" : null;
      const zones = Array.isArray(field("zones")) ? (field("zones") as string[]).map((z) => ZONE_LABEL[z] ?? z) : [];
      const titleOk = r.sources?.["hub.title"]?.status === "ok";
      const noRegister = titleOk && !main && !t && r.prefill.forms.legalFloorArea == null;
      const registeredAs = main && /아파트/.test(main) ? "apartment" : main && /연립/.test(main) ? "row_house" : null;
      setReg({ ...base, status: "ok", building, mainPurpose: main, floorArea: r.prefill.forms.legalFloorArea,
        useApprovalDate: r.prefill.forms.useApprovalDate, zones, noRegister, registeredAs,
        structure: structureFromRegister(r.prefill.forms.structure), landPrice: r.prefill.estimateHints?.landPricePerSqm ?? null });
      if (building) {
        setA((x) => (answeredRef.current.has("building") ? x : { ...x, building, size: "unknown" }));
      }
    } catch { setReg({ ...base, status: "failed" }); }
  }

  if (done && result) {
    const vt = VERDICT_TEXT[result.verdict];
    const buildingType = a.building === "villa" ? "multi_unit" : isDetached(a.building) ? "detached" : a.building === "multi_household" ? "multi_household" : "";
    const summary = [
      a.violations.filter((v) => v !== "unknown").map((v) => VIOLATION_LABEL[v]).join(", ") || "위반 내용 모름",
      a.area !== "unknown" ? `넓이 ${areaLabel(a.area)}` : "",
    ].filter(Boolean).join(" · ");
    const sendText = shareText([
      "[양성화 1분 자가진단 결과]",
      reg?.roadAddr && `주소: ${reg.roadAddr}`,
      `판정: ${vt.badge} — ${vt.title}`,
      `위반: ${summary}`,
      result.cost && `예상 법정 비용: ${range(result.cost.total)} (과태료 ${range(result.cost.fine)}, 취득세 등 ${range(result.cost.tax)})`,
      result.cost && "건축사 보수는 별도입니다.",
      "※ 입력한 답으로 계산한 참고용 결과입니다. 최종 판단은 관할 시·군·구청이 합니다.",
      `직접 해 보기: ${shareLink("/check")}`,
    ]);
    return (
      <div className="quiz" ref={top}>
        <PrintHead kind="1분 자가진단" />
        <div className={`verdict ${result.verdict}`} role="status">
          <div className="head"><span className="badge">{vt.badge}</span></div>
          <h2>{vt.title}</h2>
          <ul className="reasons">
            {result.reasons.map((r, k) => <li key={k} className={r.tone}>{r.text}</li>)}
          </ul>
        </div>

        <section className="card">
          <h2>예상 비용</h2>
          {result.cost ? (
            <>
              <p className="money">{range(result.cost.total)}</p>
              <p className="money-sub">과태료 {range(result.cost.fine)} · 취득세 등 {range(result.cost.tax)}</p>
              {result.fineZero === "all" && <div className="note ok" style={{ marginTop: 10 }}>이미 낸 이행강제금이 과태료(1회분의 5배)보다 많거나 같아서 <strong>과태료는 내지 않아도 됩니다</strong>. 취득세 등은 따로 냅니다.</div>}
              {result.fineZero === "low" && <p className="small muted" style={{ marginTop: 6 }}>범위의 낮은 쪽은 이행강제금을 5번 이상 내서 과태료가 0원인 경우입니다.</p>}
              <p className="sub" style={{ marginTop: 12 }}>
                시·군·구청에 내는 법정 비용입니다. 건물의 실제 시가표준액과 지자체 조례에 따라 달라지며, 도면 작성·현장조사·신고 대행을 맡기는 <strong>건축사 보수는 따로</strong> 상담 때 안내해 드립니다.
              </p>
            </>
          ) : result.verdict === "unlikely" ? (
            <p className="sub" style={{ margin: 0 }}>이번 특별법 대상이 아니면 특별법의 과태료 계산은 적용되지 않습니다. 대신 일반 건축법 절차(추인 허가, 원상복구, 이행강제금)를 따르게 되어, 건물 상황에 맞는 방법을 상담 때 건축사가 안내해 드립니다.</p>
          ) : (
            <p className="sub" style={{ margin: 0 }}>위반 부분의 종류나 넓이를 알면 금액을 계산할 수 있습니다. 상담을 신청하시면 건축사가 건축물대장과 현장을 보고 알려 드립니다.</p>
          )}
          {result.notes.length > 0 && (
            <ul style={{ margin: "12px 0 0", paddingLeft: 18, color: "var(--muted)", fontSize: 15 }}>
              {result.notes.map((n, k) => <li key={k} style={{ margin: "4px 0" }}>{n}</li>)}
            </ul>
          )}
        </section>

        {result.engine.result && result.basis && (
          <CalcBasis est={result.engine.result} warnings={false} intro={
            <p className="sub" style={{ margin: "0 0 6px" }}>
              위 범위는 넓이 {result.basis.area.low}~{result.basis.area.high}㎡
              {result.basis.floor ? ", 이행강제금 비율 70%(신고 대상)~100%(허가 대상)" : ""}로 계산했습니다.
              아래는 그 가운데인 <strong>{result.basis.area.mid}㎡{result.basis.floor ? ", 허가 대상(100%)" : ""}</strong>
              {result.basis.paid ? `, 이행강제금 ${result.basis.paid}번 낸 경우` : ""}의 계산입니다.
              {result.basis.floor && (result.basis.structure
                ? ` 늘린 부분은 「${STRUCTURES[result.basis.structure].label}」로 계산했습니다.`
                : " 늘린 부분은 건물과 같은 구조로 계산했습니다.")}
              {result.basis.built && ` 지은 해는 ${result.basis.built.high}년으로 넣었습니다${result.basis.built.low !== result.basis.built.high ? ` (범위의 낮은 쪽은 ${result.basis.built.low}년${result.basis.lowAsPanel ? ", 샌드위치 판넬" : ""})` : ""}.`}
              {!result.basis.fromAddress && ` 주소를 고르지 않아 위치지수 1${result.basis.built ? "" : ", 잔가율 0.8"}을 가정했습니다 (주소를 고르면 개별공시지가로 계산합니다).`}
            </p>
          } />
        )}

        {result.verdict !== "unlikely" && !result.registerConflict && (
          <LedgerAfter
            kind={a.building === "villa" ? "collective" : "general"}
            address={reg?.jibunAddr || reg?.roadAddr || "우리 집 주소"}
            use={(reg?.mainPurpose && /주택|근린생활/.test(reg.mainPurpose) ? reg.mainPurpose : null) || (BUILDINGS.find((x) => x.v === a.building && a.building !== "unknown")?.t.replace(/ \(.+\)$/, "") ?? "주택")}
            area={reg?.floorArea != null && a.building !== "villa" ? `${reg.floorArea.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}㎡` : a.size !== "unknown" && a.building !== "unknown" ? (SIZES[a.building].find((x) => x.v === a.size)?.t ?? "-") : "-"}
            violation={[
              a.violations.filter((v) => v !== "unknown").map((v) => SHORT_VIOLATION[v]).join(", ") || "위반 부분",
              a.area !== "unknown" ? areaLabel(a.area) : "",
            ].filter(Boolean).join(" ")}
          />
        )}

        <ResultShare title="양성화 자가진단 결과" text={sendText} />

        <section className="card">
          <h2>미리 준비하면 좋은 것</h2>
          <p className="small muted no-print" style={{ margin: "0 0 4px" }}>준비한 것을 체크해 두세요. 이 창을 닫기 전까지 기억합니다.</p>
          <ul className="docs">{result.documents.map((d) => (
            <li key={d}><label>
              <input type="checkbox" checked={ready.has(d)} onChange={() => setReady((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; })} />
              <span>{d}</span>
            </label></li>
          ))}</ul>
        </section>

        {reg && (
          <section className="card">
            <h2>우리 건물</h2>
            {reg.parcel.pnu && <ParcelMap key={`r-${reg.parcel.pnu}`} pnu={reg.parcel.pnu} address={reg.roadAddr} height={220} />}
            <dl className="facts">
              <dt>주소</dt><dd>{reg.roadAddr}<div className="small muted">지번 {reg.jibunAddr}</div></dd>
              {reg.status === "ok" && reg.mainPurpose && <><dt>건축물대장 용도</dt><dd>{reg.mainPurpose}</dd></>}
              {reg.status === "ok" && reg.floorArea != null && <><dt>대장상 연면적</dt><dd>{reg.floorArea.toLocaleString("ko-KR")}㎡ <span className="small muted">(불법으로 늘린 부분은 빠진 넓이)</span></dd></>}
              {reg.status === "ok" && reg.useApprovalDate && <><dt>사용승인일</dt><dd>{fmtDate(reg.useApprovalDate)}</dd></>}
            </dl>
            {reg.status === "ok" && reg.zones.length > 0 && (
              <div className="note warn">대지가 {reg.zones.join(", ")}에 포함되어 있어 이번 특별법 대상에서 빠질 수 있습니다. 구역 지정 전에 지은 건물 등 예외가 있으니 상담 때 확인해 드립니다.</div>
            )}
            {reg.status === "ok" && reg.noRegister && (
              <div className="note warn">이 주소에는 건축물대장이 없습니다. 건물 전체를 허가 없이 지었거나 지번이 다를 수 있습니다. 상담 때 건축사가 확인합니다.</div>
            )}
            {reg.status === "failed" && <p className="small muted" style={{ margin: 0 }}>건축물대장을 지금 불러오지 못했습니다. 주소는 상담 신청에 그대로 전달되고, 건축사가 직접 확인합니다.</p>}
          </section>
        )}

        {result.verdict === "unlikely" && (
          <p className="sub">대상이 아니라고 나와도 궁금하면 상담을 신청해 주세요. 건축사가 건축물대장과 현장을 보고 다시 확인합니다.</p>
        )}
        <ApplyForm prefill={{
            parcel: reg?.parcel ?? null,
            address: reg ? `${reg.roadAddr} (지번 ${reg.jibunAddr})`.slice(0, 200) : "",
            buildingType,
            violationSummary: `[1분 자가진단] ${summary}`,
            estViolationArea: 0,
            completedByCutoff: a.completed,
            selfCheck: {
              eligibility: result.engine.eligibility,
              ...(result.engine.estimate ? { estimate: result.engine.estimate } : {}),
              form: { v: "easy1", answers: a, verdict: result.verdict },
            },
          }} />

        <div className="nav">
          <button className="btn line" onClick={restart}>처음부터 다시</button>
          <Link className="btn line" href="/diagnosis" onClick={() => {
            try {
              const place = reg ? { parcel: reg.parcel, roadAddr: reg.roadAddr, jibunAddr: reg.jibunAddr } : null;
              sessionStorage.setItem(EASY_HANDOFF_KEY, JSON.stringify({ a, place } satisfies EasyHandoff));
            } catch { /* 저장 못 하면 빈 정밀진단으로 */ }
          }}>정밀진단으로 자세히</Link>
        </div>
        <p className="why">이 결과는 입력하신 답을 바탕으로 한 참고용입니다. 최종 판단과 금액은 건축사의 현장조사와 관할 시·군·구청 심의로 정해집니다.</p>
      </div>
    );
  }

  const at = ALL_STEPS.indexOf(step);
  const pct = Math.round((at / ALL_STEPS.length) * 100);
  const canNext = step === "address" || (step === "violations" ? a.violations.length > 0
    : answered.has(step) || (step === "building" && !!reg?.building && a.building === reg.building));
  return (
    <div className="quiz" ref={top}>
      <div className="bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <div className="count"><span>{at + 1} / {ALL_STEPS.length}</span><span>1분 자가진단</span></div>

      {step === "address" && (<>
        <h1>건물 주소를 알려 주세요</h1>
        <p className="help">도로명이나 지번으로 찾으면 건축물대장을 불러와 건물 종류와 넓이를 미리 확인합니다.</p>
        <form className="search" onSubmit={search}>
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 연남동 373-20 또는 연남로 4" aria-label="주소 검색" autoComplete="street-address" />
          <button className="btn" disabled={searching || q.trim().length < 2}>{searching ? "찾는 중…" : "찾기"}</button>
        </form>
        {searchErr && <div className="note bad">{searchErr}</div>}
        {found && found.length === 0 && <p className="help">검색 결과가 없습니다. 동 이름과 번지(예: 연남동 373-20)로 찾아 보세요.</p>}
        {found && found.length > 0 && (
          <div className="opts">
            {found.slice(0, 8).map((f) => (
              <Opt key={f.parcel.pnu ?? f.candidate.roadAddr} on={reg?.parcel.pnu === f.parcel.pnu} onClick={() => pick(f)}
                t={f.candidate.roadAddr} d={`지번 ${f.candidate.jibunAddr}`} />
            ))}
          </div>
        )}
        {reg && !found && (<>
          <p className="help">선택한 주소: <strong>{reg.roadAddr}</strong> (지번 {reg.jibunAddr})<br />노란 선 안이 이 지번의 땅입니다. 우리 건물이 맞으면 다음을 누르세요.</p>
          {reg.parcel.pnu && <ParcelMap key={reg.parcel.pnu} pnu={reg.parcel.pnu} address={reg.roadAddr} height={260} />}
        </>)}
      </>)}

      {step === "violations" && (<>
        <h1>어떤 부분이 문제인가요?</h1>
        <p className="help">해당하는 것을 모두 고르세요. 그림과 비슷하면 됩니다.</p>
        {reg?.noRegister && (
          <div className="note warn">이 주소에는 건축물대장이 없습니다. 건물 전체를 허가 없이 지었다면 &lsquo;{VIOLATION_LABEL.whole_building}&rsquo;을 고르세요.</div>
        )}
        <div className="opts">
          {VIOLATIONS.map((v) => (
            <Opt key={v} on={a.violations.includes(v)} onClick={() => toggleViolation(v)} t={VIOLATION_LABEL[v]} picto={v} />
          ))}
        </div>
      </>)}

      {step === "building" && (<>
        <h1>어떤 건물인가요?</h1>
        <p className="help">건물 종류마다 대상이 되는 면적 기준이 다릅니다.</p>
        {reg?.status === "loading" && <p className="help">건축물대장을 불러오는 중입니다…</p>}
        {reg?.status === "ok" && reg.mainPurpose && (
          <p className="help">건축물대장에는 <strong>「{reg.mainPurpose}」</strong>{josa(`「${reg.mainPurpose}」`, "으로/로").slice(`「${reg.mainPurpose}」`.length)} 되어 있습니다.{reg.building ? " 그에 맞는 건물을 미리 골라 두었습니다. 맞으면 그 칸이나 「다음」을 누르고, 다르면 실제 건물을 누르세요." : ""}</p>
        )}
        {reg?.registeredAs && (
          <div className="note warn">{reg.registeredAs === "apartment" ? "아파트" : "연립주택"}는 이번 특별법 대상이 아닙니다 (단독·다가구·다세대주택과 집으로 쓰는 근린생활시설만 대상). 주소를 잘못 골랐다면 이전으로 돌아가 다시 찾아 주세요.</div>
        )}
        <div className="opts">
          {BUILDINGS.map((b) => (
            <Opt key={b.v} on={(answered.has("building") || reg?.building === b.v) && a.building === b.v} onClick={() => choose("building", "building", b.v)} t={b.t} d={b.d} picto={b.v === "unknown" ? "unknown" : b.v === "farm_house" ? "detached" : b.v} />
          ))}
        </div>
      </>)}

      {step === "completed" && (<>
        <h1>2023년 12월 31일에 이미 지금 모습이었나요?</h1>
        <p className="help">이번 특별법은 2023년 말까지 다 지어진 건물만 대상입니다. 그 뒤에 짓거나 고친 부분은 대상이 아닙니다.</p>
        <div className="opts">
          {([["yes", "네, 그 전부터 지금 모습이었어요"], ["no", "아니요, 2024년 이후에 짓거나 고쳤어요"], ["unknown", "잘 모르겠어요"]] as [YNU, string][]).map(([v, t]) => (
            <Opt key={v} on={answered.has("completed") && a.completed === v} onClick={() => choose("completed", "completed", v)} t={t}
              d={v === "unknown" ? "항공사진·로드뷰 촬영일로 확인할 수 있습니다" : undefined} />
          ))}
        </div>
      </>)}

      {step === "size" && (<>
        <h1>{a.building === "villa" ? "우리 집(세대) 전용면적은 얼마인가요?" : "건물 전체 연면적은 얼마인가요?"}</h1>
        <p className="help">
          {a.building === "villa"
            ? "등기부등본이나 분양 서류의 '전용면적'입니다. 불법으로 넓힌 부분까지 합친 넓이로 고르세요."
            : "건축물대장의 '연면적'입니다. 불법으로 늘린 부분까지 합친 넓이로 고르세요."}
        </p>
        {a.building !== "villa" && reg?.status === "ok" && reg.floorArea != null && (
          <p className="help">이 건물의 대장상 연면적은 <strong>{reg.floorArea.toLocaleString("ko-KR")}㎡</strong>예요. 여기에 불법으로 늘린 넓이를 더해 고르세요.</p>
        )}
        <div className="opts">
          {SIZES[a.building].map((s) => (
            <Opt key={s.v} on={answered.has("size") && a.size === s.v} onClick={() => choose("size", "size", s.v)} t={s.t} d={s.d} />
          ))}
        </div>
      </>)}

      {step === "half" && (<>
        <h1>건물 전체의 절반 이상을 집으로 쓰고 있나요?</h1>
        <p className="help">상가로 허가받은 건물은 연면적의 절반 이상을 2023년 이전부터 집으로 쓰고 있어야 대상입니다.</p>
        <div className="opts">
          {([["yes", "네, 절반 이상이 집이에요"], ["no", "아니요, 상가가 더 많아요"], ["unknown", "잘 모르겠어요"]] as [YNU, string][]).map(([v, t]) => (
            <Opt key={v} on={answered.has("half") && a.residentialHalf === v} onClick={() => choose("half", "residentialHalf", v)} t={t} />
          ))}
        </div>
      </>)}

      {step === "area" && (<>
        <h1>{a.violations.includes("whole_building") ? "허가 없이 지은 건물(별채)은 얼마나 넓은가요?" : "불법으로 늘리거나 바꾼 부분은 얼마나 넓은가요?"}</h1>
        <p className="help">{a.violations.includes("whole_building")
          ? "모든 층 바닥 넓이를 합친 넓이입니다. 대략이면 됩니다. 과태료와 취득세가 이 넓이로 정해집니다."
          : "대략이면 됩니다. 과태료와 취득세가 이 넓이로 정해집니다."}</p>
        <div className="opts">
          {AREAS.filter((x) => a.violations.includes("whole_building") || (x.v !== "a165" && x.v !== "a330")).map((x) => (
            <Opt key={x.v} on={answered.has("area") && a.area === x.v} onClick={() => choose("area", "area", x.v)} t={x.t} d={x.d} />
          ))}
        </div>
      </>)}

      {step === "structure" && (<>
        <h1>{a.violations.includes("whole_building") ? "허가 없이 지은 건물은 무엇으로 지었나요?" : "늘린 부분은 무엇으로 지었나요?"}</h1>
        <p className="help">이행강제금과 과태료는 그 부분의 시가표준액으로 계산하는데, 시가표준액은 구조(재료)에 따라 크게 달라집니다.
          {reg?.structure ? ` 건축물대장에는 건물 구조가 「${STRUCTURES[reg.structure].label}」로 되어 있습니다.` : ""}</p>
        <div className="opts">
          {PART_STRUCTS.map((x) => (
            <Opt key={x.v} on={answered.has("structure") && (a.partStructure ?? "unknown") === x.v} onClick={() => choose("structure", "partStructure", x.v)}
              t={x.t} d={x.v === "same" && reg?.structure ? `${STRUCTURES[reg.structure].label} · 구조지수 ${STRUCTURES[reg.structure].index}` : x.d} />
          ))}
        </div>
      </>)}

      {step === "built" && (<>
        <h1>{a.violations.includes("whole_building") ? "허가 없이 지은 건물은 언제 지었나요?" : "늘린 부분은 언제 지었나요?"}</h1>
        <p className="help">시가표준액은 지은 지 오래될수록 낮아져 과태료도 줄어듭니다. 샌드위치 판넬·경량철골·블록은 10년쯤 지나면 처음의 10분의 1까지 내려갑니다. 정확히 몰라도 대략 고르시면 됩니다.</p>
        <div className="opts">
          {BUILTS.map((x) => (
            <Opt key={x.v} on={answered.has("built") && (a.partBuilt ?? "unknown") === x.v} onClick={() => choose("built", "partBuilt", x.v)} t={x.t} d={x.d} />
          ))}
        </div>
      </>)}

      {step === "paid" && (<>
        <h1>이 위반으로 이행강제금을 몇 번 냈나요?</h1>
        <p className="help">이미 낸 이행강제금은 과태료에서 빠집니다. 시·군·구청에서 받은 고지서 횟수를 떠올려 보세요.</p>
        <div className="opts two">
          {PAID.map((x) => (
            <Opt key={x.v} on={answered.has("paid") && a.paid === x.v} onClick={() => choose("paid", "paid", x.v)} t={x.t} />
          ))}
        </div>
      </>)}

      <div className="nav ask">
        <button className="btn line" disabled={at === 0} onClick={back}>이전</button>
        {step === "address" && !reg
          ? <button className="btn line" onClick={() => { setAnswered((s) => new Set(s).add("address")); next(); }}>주소 없이 계속</button>
          : <button className="btn" disabled={!canNext} onClick={() => { setAnswered((s) => new Set(s).add(step)); next(); }}>다음</button>}
      </div>
      <p className="why">답한 내용은 이 창에만 보관되고, 상담을 신청할 때만 건축사에게 전달됩니다.</p>
    </div>
  );
}
