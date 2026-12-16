"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  areaLabel, easyCheck, VIOLATION_LABEL,
  type EasyAnswers, type EasyArea, type EasyBuilding, type EasyPaid, type EasySize, type EasyViolation, type YNU,
} from "@/domain/easyCheck";
import ApplyForm from "../_components/ApplyForm";
import ParcelMap from "../_components/ParcelMap";
import { api } from "../_components/api";
import { Picto } from "../_components/Pictos";

type StepId = "address" | "violations" | "building" | "completed" | "size" | "half" | "area" | "paid";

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
};
type LookupRes = {
  prefill: {
    fields: { key: string; value: unknown }[];
    forms: { mainPurpose: string | null; legalFloorArea: number | null; useApprovalDate: string | null };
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

const PAID: { v: EasyPaid; t: string }[] = [
  { v: "never", t: "낸 적 없어요" }, { v: "1", t: "1번" }, { v: "2", t: "2번" }, { v: "3", t: "3번" },
  { v: "4", t: "4번" }, { v: "5plus", t: "5번 이상" }, { v: "unknown", t: "잘 모르겠어요" },
];

const VIOLATIONS: EasyViolation[] = ["rooftop", "balcony", "piloti", "whole_building", "split_units", "ngs_housing", "unknown"];

function stepsFor(x: EasyAnswers): StepId[] {
  const ngs = x.building === "ngs_building" || x.violations.includes("ngs_housing");
  return ["address", "violations", "building", "completed", ...(x.building !== "unknown" ? ["size" as const] : []), ...(ngs ? ["half" as const] : []), "area", "paid"];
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
  const top = useRef<HTMLDivElement>(null);

  const answeredRef = useRef(answered);
  answeredRef.current = answered;
  const steps = useMemo(() => stepsFor(a), [a]);
  const step = steps[Math.min(i, steps.length - 1)]!;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const result = useMemo(() => (done ? easyCheck(a, today) : null), [done, a, today]);

  const scrollTop = () => top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  const goTo = (ns: StepId[], from: StepId) => {
    const at = ns.indexOf(from);
    if (at + 1 >= ns.length) setDone(true); else setI(at + 1);
    scrollTop();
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
      if (v === "unknown") return { ...x, violations: x.violations.includes("unknown") ? [] : ["unknown"] };
      const rest = x.violations.filter((y) => y !== "unknown");
      const violations = rest.includes(v) ? rest.filter((y) => y !== v) : [...rest, v];
      // 건물 전체 전용 넓이 구간을 골랐다가 '건물 전체'를 빼면 넓이를 다시 묻도록
      const bigArea = x.area === "a165" || x.area === "a330";
      return { ...x, violations, ...(bigArea && !violations.includes("whole_building") ? { area: "unknown" as EasyArea } : {}) };
    });
  };

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setSearching(true); setSearchErr(""); setFound(null);
    try { setFound(await api<Found[]>(`/api/address?q=${encodeURIComponent(q.trim())}`)); }
    catch (err) { setSearchErr((err as Error).message); }
    finally { setSearching(false); }
  }

  /** 주소를 고르면 건축물대장을 불러와 건물 종류를 미리 골라 둠. 조회가 실패해도 주소는 그대로 접수에 씀 */
  async function pick(f: Found) {
    const base: Reg = { parcel: f.parcel, roadAddr: f.candidate.roadAddr, jibunAddr: f.candidate.jibunAddr, status: "loading",
      building: null, mainPurpose: null, floorArea: null, useApprovalDate: null, zones: [], noRegister: false };
    setReg(base); setFound(null);
    setAnswered((s) => new Set(s).add("address"));
    // 다음으로 바로 넘기지 않고 지도에서 건물이 맞는지 확인하게 함
    try {
      const r = await api<LookupRes>("/api/lookup", { body: { parcel: f.parcel } });
      const field = (k: string) => r.prefill.fields.find((x) => x.key === k)?.value;
      const t = field("buildingType");
      const main = r.prefill.forms.mainPurpose;
      const building: EasyBuilding | null =
        t === "multi_unit" ? "villa" : t === "detached" ? "detached" : t === "multi_household" ? "multi_household"
          : main && /근린생활/.test(main) ? "ngs_building" : null;
      const zones = Array.isArray(field("zones")) ? (field("zones") as string[]).map((z) => ZONE_LABEL[z] ?? z) : [];
      const titleOk = r.sources?.["hub.title"]?.status === "ok";
      const noRegister = titleOk && !main && !t && r.prefill.forms.legalFloorArea == null;
      setReg({ ...base, status: "ok", building, mainPurpose: main, floorArea: r.prefill.forms.legalFloorArea,
        useApprovalDate: r.prefill.forms.useApprovalDate, zones, noRegister });
      if (building) {
        setA((x) => (answeredRef.current.has("building") ? x : { ...x, building, size: "unknown" }));
      }
    } catch { setReg({ ...base, status: "failed" }); }
  }

  if (done && result) {
    const vt = VERDICT_TEXT[result.verdict];
    const buildingType = a.building === "villa" ? "multi_unit" : a.building === "detached" ? "detached" : a.building === "multi_household" ? "multi_household" : "";
    const summary = [
      a.violations.filter((v) => v !== "unknown").map((v) => VIOLATION_LABEL[v]).join(", ") || "위반 내용 모름",
      a.area !== "unknown" ? `넓이 ${areaLabel(a.area)}` : "",
    ].filter(Boolean).join(" · ");
    return (
      <div className="quiz" ref={top}>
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
              <p className="sub" style={{ marginTop: 12 }}>
                구청에 내는 법정 비용입니다. 건물의 실제 시가표준액과 지자체 조례에 따라 달라지며, 도면 작성·현장조사·신고 대행을 맡기는 <strong>건축사 보수는 따로</strong> 상담 때 안내해 드립니다.
              </p>
            </>
          ) : (
            <p className="sub" style={{ margin: 0 }}>위반 부분의 종류나 넓이를 알면 금액을 계산할 수 있습니다. 상담을 신청하시면 건축사가 건축물대장과 현장을 보고 알려 드립니다.</p>
          )}
          {result.notes.length > 0 && (
            <ul style={{ margin: "12px 0 0", paddingLeft: 18, color: "var(--muted)", fontSize: 15 }}>
              {result.notes.map((n, k) => <li key={k} style={{ margin: "4px 0" }}>{n}</li>)}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>미리 준비하면 좋은 것</h2>
          <ul className="docs">{result.documents.map((d) => <li key={d}>{d}</li>)}</ul>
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
          <p className="sub">대상이 아니라고 나와도 건물 상황에 따라 다른 방법(일반 추인 허가, 원상복구 등)이 있을 수 있습니다. 궁금하면 그래도 상담을 신청해 주세요.</p>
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
          <button className="btn line" onClick={() => { setDone(false); setI(0); setA(EMPTY); setAnswered(new Set()); setReg(null); setQ(""); setFound(null); scrollTop(); }}>처음부터 다시</button>
          <Link className="btn line" href="/calc">자세히 계산하기</Link>
        </div>
        <p className="why">이 결과는 입력하신 답을 바탕으로 한 참고용입니다. 최종 판단과 금액은 건축사의 현장조사와 관할 구청 심의로 정해집니다.</p>
      </div>
    );
  }

  const pct = Math.round((i / steps.length) * 100);
  return (
    <div className="quiz" ref={top}>
      <div className="bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <div className="count"><span>{i + 1} / {steps.length}</span><span>1분 자가진단</span></div>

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
          <p className="help">건축물대장에는 <strong>「{reg.mainPurpose}」</strong>로 되어 있어요.{reg.building ? " 맞으면 그대로 다음을 누르세요." : ""}</p>
        )}
        <div className="opts">
          {BUILDINGS.map((b) => (
            <Opt key={b.v} on={(answered.has("building") || reg?.building === b.v) && a.building === b.v} onClick={() => choose("building", "building", b.v)} t={b.t} d={b.d} picto={b.v === "unknown" ? "unknown" : b.v} />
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

      {step === "paid" && (<>
        <h1>이 위반으로 이행강제금을 몇 번 냈나요?</h1>
        <p className="help">이미 낸 이행강제금은 과태료에서 빠집니다. 구청에서 받은 고지서 횟수를 떠올려 보세요.</p>
        <div className="opts two">
          {PAID.map((x) => (
            <Opt key={x.v} on={answered.has("paid") && a.paid === x.v} onClick={() => choose("paid", "paid", x.v)} t={x.t} />
          ))}
        </div>
      </>)}

      <div className="nav">
        <button className="btn line" disabled={i === 0} onClick={() => { setI(i - 1); scrollTop(); }}>이전</button>
        {step === "address" && (reg
          ? <button className="btn" onClick={next}>다음</button>
          : <button className="btn line" onClick={() => { setAnswered((s) => new Set(s).add("address")); next(); }}>주소 없이 계속</button>)}
        {step === "violations" && (
          <button className="btn" disabled={a.violations.length === 0} onClick={() => { setAnswered((s) => new Set(s).add("violations")); next(); }}>다음</button>
        )}
        {step !== "violations" && step !== "address" && (answered.has(step) || (step === "building" && !!reg?.building && a.building === reg.building)) && <button className="btn" onClick={next}>다음</button>}
      </div>
      <p className="why">답한 내용은 상담을 신청할 때만 저장됩니다.</p>
    </div>
  );
}
