"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Prefill, SourceStatus } from "@/domain/registry";
import type { BuildingType, EligibilityResult, ExclusionZone } from "@/domain/eligibility";
import type { CaseEstimate, Line } from "@/domain/fees";
import ApplyForm from "./ApplyForm";
import ParcelMap from "./ParcelMap";
import { emptyStd, newViolation, SURVEY_STEPS, type FormState, type Kind, type StdForm, type Unit, type Violation, type YNU, type ZoneRow } from "./selfCheckForm";
import { ItemStd, itemHasOwn, itemStdPayload, liveBreakdown, StdEditor, stdPayload } from "./StdValueEditor";
import { structureFromRegister } from "@/domain/stdValueTables";
import { isDemoClient } from "@/demo/flag";

/* ───────────────────────── types & labels ───────────────────────── */

type Candidate = { roadAddr: string; jibunAddr: string; zipNo: string | null; buildingName: string | null; isMultiFamily: boolean };
type Parcel = Record<string, string | null> & { pnu: string };
type Row = { candidate: Candidate; parcel: Parcel };
type Lookup = { prefill: Prefill; sources: Record<string, SourceStatus> };
const TYPE_LABEL: Record<BuildingType, string> = {
  multi_unit: "다세대주택",
  multi_household: "다가구주택",
  detached: "단독주택",
};
const KIND_LABEL: Record<Kind, string> = {
  unpermitted: "무허가 증축·신축 (100%)",
  bcr_excess: "건폐율 초과 (80%)",
  far_excess: "용적률 초과 (90%)",
  unreported: "무신고 증축·대수선 (70%)",
  other: "기타 위반 (용도변경 등)",
};
const ZONE_LABEL: Record<ExclusionZone, string> = {
  planning_facility_site: "도시·군계획시설 부지",
  greenbelt: "개발제한구역",
  military_protection: "군사기지·군사시설 보호구역",
  road_side_zone: "접도구역",
  urban_development_zone: "도시개발구역",
  redevelopment_zone: "정비구역",
  protected_forest: "보전산지",
  disaster_or_env_zone: "상습재해구역 등",
};
const ZONE_HAS_EXCEPTION: ExclusionZone[] = ["greenbelt", "military_protection", "urban_development_zone", "redevelopment_zone"];
const SOURCE_LABEL: Record<string, string> = {
  "hub.title": "건축물대장 표제부",
  "hub.recap": "총괄표제부",
  "hub.floors": "층별개요",
  "hub.exposArea": "전유공용면적",
  "hub.zones": "지역지구구역",
  "vworld.landUse": "토지이용계획",
  "vworld.landPrice": "개별공시지가",
  "vworld.landChar": "토지특성",
};
const VERDICT_TEXT = {
  eligible: { big: "신고 대상으로 보입니다", sub: "입력하신 내용 기준입니다. 건축사 현장조사로 확정됩니다." },
  ineligible: { big: "신고 대상이 아닌 것으로 보입니다", sub: "아래 사유를 확인하세요. 사실관계가 다르면 건축사와 상담하세요." },
  needs_review: { big: "건축사 확인이 필요합니다", sub: "자동으로 판단할 수 없는 항목이 있습니다. 아래 내용을 확인하세요." },
} as const;

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const n = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const fmtArea = (x: number | null | undefined) => (x == null ? "-" : `${x.toLocaleString("ko-KR")}㎡`);
const fmtTime = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtDate = (s: string | null) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}` : s ?? "-");

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  // 데모 모드: 사건 저장·대장 불러오기는 이 브라우저의 예시 데이터로 (공공데이터 조회는 그대로)
  if (isDemoClient()) {
    const { demoApi, passThrough } = await import("@/demo/router");
    if (!passThrough(url)) return (await demoApi(url, init?.method ?? "GET", init?.body ? JSON.parse(String(init.body)) : undefined)) as T;
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  if (!json.ok) throw new Error(json.message ?? json.error ?? "요청 실패");
  return json.data as T;
}

/* ───────────────────────── small inputs ───────────────────────── */

function Radio<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="radio">
      {options.map(([v, label]) => (
        <label key={v} className={value === v ? "sel" : ""}>
          <input type="radio" checked={value === v} onChange={() => onChange(v)} />
          {label}
        </label>
      ))}
    </div>
  );
}

function Num({ label, value, onChange, hint, unit, placeholder }: { label: string; value: string; onChange: (v: string) => void; hint?: string; unit?: string; placeholder?: string }) {
  return (
    <label className="f">
      <span>{label}{unit ? ` (${unit})` : ""}</span>
      <input type="number" inputMode="decimal" min={0} step="any" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  if (!lines.length) return null;
  return (
    <table className="t">
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <td>{l.label}<div style={{ color: "var(--faint)", fontSize: 12 }}>{l.formula} · {l.basis}</div></td>
            <td className="num">{won(l.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ───────────────────────── main ───────────────────────── */

/**
 * citizen: 자가진단 → 결과 → 상담 신청 (default)
 * survey:  건축사 현장조사 입력. Opens on the form, saves to the case, server recomputes.
 */
export interface SurveyMode {
  caseId: string;
  address: string;
  initial: FormState | null;
  onSaved?: () => void;
  caseNo?: string;
  officeName?: string;
  /** 저장 뒤 사건을 다음 단계로 넘기는 버튼 (CaseWorkspace가 확인창과 함께 처리) */
  next?: { label: string; run: () => void };
}

export default function SelfCheck({ survey }: { survey?: SurveyMode } = {}) {
  const [step, setStep] = useState<0 | 1 | 2 | 3>(survey ? 2 : 0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // step 0 — address
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<Row | null>(null);

  // step 1 — lookup
  const [lookup, setLookup] = useState<Lookup | null>(null);

  // step 2 — form
  const [buildingType, setBuildingType] = useState<BuildingType | "">("");
  const [completed, setCompleted] = useState<YNU>("unknown");
  const [legalTotal, setLegalTotal] = useState("");
  const [legalResi, setLegalResi] = useState("");
  const [units, setUnits] = useState<Unit[]>([]);
  const [violations, setViolations] = useState<Violation[]>([newViolation()]);
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [nfHousing, setNfHousing] = useState(false);
  const [nfSince, setNfSince] = useState<YNU>("unknown");
  const [detachedMax, setDetachedMax] = useState("");
  const [road, setRoad] = useState("");
  const [landRight, setLandRight] = useState<FormState["landRight"]>("owned");
  const [unpaid, setUnpaid] = useState<YNU>("no");
  const [unpaidAmount, setUnpaidAmount] = useState("");
  const [priorCount, setPriorCount] = useState("0");
  const [priorPaid, setPriorPaid] = useState("0");
  const [unitIncrease, setUnitIncrease] = useState(false);
  const [asOfDate, setAsOfDate] = useState("");
  // 시가표준액
  const [stdMode, setStdMode] = useState<FormState["stdMode"]>("computed");
  const [std, setStd] = useState<StdForm>(emptyStd());
  // 현장조사 단계 (건축사): 단계마다 「확인」 시각을 남김
  const [sub, setSub] = useState(0);
  const [confirmed, setConfirmed] = useState<FormState["confirmed"]>({});
  const [preview, setPreview] = useState<{ eligibility: EligibilityResult | null; estimate: CaseEstimate | null } | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [official, setOfficial] = useState("");
  const [officialYear, setOfficialYear] = useState("");
  const [idx, setIdx] = useState({ structure: "1", usage: "1", location: "1", residual: "0.8" });
  // 건축사용 세부 설정
  const [ordinanceRate, setOrdinanceRate] = useState("");
  const [smallReduction, setSmallReduction] = useState("");
  const [aggravation, setAggravation] = useState("");
  const [requiredSlots, setRequiredSlots] = useState("");
  const [costPerSlot, setCostPerSlot] = useState("");

  // step 3 — result
  const [result, setResult] = useState<{ eligibility: EligibilityResult | null; estimate: CaseEstimate | null } | null>(null);
  const [lastInputs, setLastInputs] = useState<{ eligibility: unknown; estimate: unknown; form: FormState } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  /* ── raw form snapshot (saved with the case; money is always recomputed on the server) ── */
  function snapshot(): FormState {
    return {
      v: 1, buildingType, completed, legalTotal, legalResi, units, violations, zones, nfHousing, nfSince, detachedMax, road, landRight,
      unpaid, unpaidAmount, priorCount, priorPaid, unitIncrease, asOfDate, stdMode, official, officialYear, idx, std, confirmed,
      ordinanceRate, smallReduction, aggravation, requiredSlots, costPerSlot,
    };
  }
  function restore(f: FormState) {
    setBuildingType(f.buildingType); setCompleted(f.completed); setLegalTotal(f.legalTotal); setLegalResi(f.legalResi);
    setUnits(f.units); setViolations(f.violations.length ? f.violations : [newViolation()]); setZones(f.zones);
    setNfHousing(f.nfHousing); setNfSince(f.nfSince); setDetachedMax(f.detachedMax); setRoad(f.road); setLandRight(f.landRight);
    setUnpaid(f.unpaid); setUnpaidAmount(f.unpaidAmount); setPriorCount(f.priorCount); setPriorPaid(f.priorPaid);
    setUnitIncrease(f.unitIncrease); setAsOfDate(f.asOfDate); setStdMode(f.stdMode); setOfficial(f.official); setOfficialYear(f.officialYear);
    setIdx(f.idx); setStd(f.std); setConfirmed(f.confirmed); setOrdinanceRate(f.ordinanceRate); setSmallReduction(f.smallReduction); setAggravation(f.aggravation);
    setRequiredSlots(f.requiredSlots); setCostPerSlot(f.costPerSlot);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (survey?.initial) restore(survey.initial);
    // 현장조사: 지수표 값(구조·공시지가·연도)이 비어 있으면 건축물대장·토지 정보를 바로 불러와 자동 적용
    const s0 = survey?.initial?.std;
    if (survey && !s0?.landPrice && !s0?.builtYear && !s0?.structure) void pullRegistry();
  }, [survey?.caseId]);

  /* ── survey: pull 건축물대장·토지 for the case and prefill ── */
  async function pullRegistry() {
    if (!survey) return;
    setBusy(true); setError("");
    try {
      const data = await api<Lookup>(`/api/cases/${survey.caseId}/registry`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}),
      });
      setLookup(data);
      applyPrefill(data.prefill);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  /* ── step 0: search ── */
  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true); setError("");
    try { setRows(await api<Row[]>(`/api/address?q=${encodeURIComponent(q.trim())}`)); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  /* ── step 1: lookup and prefill ── */
  async function pick(r: Row) {
    setPicked(r); setBusy(true); setError(""); setStep(1); setLookup(null);
    try {
      const data = await api<Lookup>("/api/lookup", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ parcel: r.parcel }),
      });
      setLookup(data);
      applyPrefill(data.prefill);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  function applyPrefill(p: Prefill) {
    const e = p.eligibility;
    setBuildingType(e.buildingType ?? "");
    setLegalTotal(e.totalFloorArea != null ? String(e.totalFloorArea) : "");
    setLegalResi(e.residentialFloorArea != null ? String(e.residentialFloorArea) : "");
    setUnits((e.unitExclusiveAreas ?? []).map((u) => ({ unit: u.unit, legal: String(u.area) })));
    const zoneNotes = (p.fields.find((f) => f.key === "zones")?.value as string[] | undefined) ?? [];
    setZones((e.zones ?? []).map((z, i) => ({ zone: z.zone, note: zoneNotes[i] ?? "", exceptionApplies: false })));
    setNfHousing(/근린생활/.test(p.forms.mainPurpose ?? ""));
    // 시가표준액 지수표: 대장의 구조·사용승인 연도, 토지의 개별공시지가로 채움 (이미 고친 값은 유지)
    const yr = p.forms.useApprovalDate && /^\d{4}/.test(p.forms.useApprovalDate) ? p.forms.useApprovalDate.slice(0, 4) : "";
    setStd((x) => ({
      ...x,
      structure: x.structure || (structureFromRegister(p.forms.structure) ?? ""),
      usage: x.usage || (/근린생활/.test(p.forms.mainPurpose ?? "") ? "commercial" : ""),
      landPrice: x.landPrice || (p.estimateHints.landPricePerSqm != null ? String(Math.round(p.estimateHints.landPricePerSqm)) : ""),
      builtYear: x.builtYear || yr,
    }));
  }

  function skipLookup() {
    setLookup(null);
    setStep(2);
  }

  /* ── derived values ── */
  const violationAreas = useMemo(() => violations.map((v) => ({ ...v, a: Math.max(0, n(v.area) || 0) })), [violations]);
  const addedTotal = violationAreas.reduce((s, v) => s + v.a, 0);
  const addedResi = violationAreas.filter((v) => v.residential).reduce((s, v) => s + v.a, 0);
  const totalAfter = (n(legalTotal) || 0) + addedTotal;
  const resiAfter = (n(legalResi) || 0) + addedResi;
  const unitAfter = (u: Unit) => (n(u.legal) || 0) + violationAreas.filter((v) => v.unit === u.unit).reduce((s, v) => s + v.a, 0);

  const missing: string[] = [];
  if (!buildingType) missing.push("건축물 유형");
  if (!(totalAfter > 0)) missing.push("연면적");
  if (buildingType === "multi_unit" && units.length === 0) missing.push("세대별 전용면적 (세대 추가)");

  /* ── step 3: calculate ── */
  async function calculate(mode: "save" | "preview" = "save") {
    if (missing.length || !buildingType) return;
    setBusy(true); setError("");
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const eligibility = {
      buildingType,
      completedByCutoff: completed,
      totalFloorArea: r2(totalAfter),
      residentialFloorArea: r2(Math.min(resiAfter, totalAfter)),
      ...(buildingType === "multi_unit" ? { unitExclusiveAreas: units.map((u) => ({ unit: u.unit.slice(0, 20), area: r2(unitAfter(u)) })) } : {}),
      ...(buildingType === "detached" && detachedMax ? { localDetachedMax: Math.min(330, Math.max(165, n(detachedMax))) } : {}),
      neighborhoodFacilityUsedAsHousing: nfHousing,
      ...(nfHousing ? { usedAsHousingSinceCutoff: nfSince } : {}),
      zones: zones.map((z) => ({ zone: z.zone, ...(ZONE_HAS_EXCEPTION.includes(z.zone) ? { exceptionApplies: z.exceptionApplies } : {}) })),
      roadWidthM: road ? n(road) : null,
      landRight,
      hasUnpaidPenalties: unpaid === "yes",
    };

    const items = violationAreas.filter((v) => v.a > 0).map((v, i) => ({
      id: v.id,
      label: (v.label.trim() || `위반 ${i + 1}`).slice(0, 100),
      kind: v.kind,
      areaSqm: r2(v.a),
      previouslyPenalized: v.previouslyPenalized,
      createsFloorArea: v.createsFloorArea,
      ...(v.kind !== "other" && ordinanceRate ? { ordinanceRate: n(ordinanceRate) } : {}),
      ...(buildingType === "multi_unit" && v.unit ? { smallTestArea: r2(unitAfter(units.find((u) => u.unit === v.unit)!)) } : {}),
      ...(stdMode === "computed" ? itemStdPayload(v) : {}),
    }));

    const stdValue = stdMode === "official" && n(official) > 0
      ? { mode: "official" as const, perSqm: Math.round(n(official)), ...(officialYear ? { valueYear: Math.round(n(officialYear)) } : {}) }
      : stdMode !== "estimated" ? stdPayload(std, "housing")
      : { mode: "estimated" as const, structureIndex: n(idx.structure) || 1, usageIndex: n(idx.usage) || 1, locationIndex: n(idx.location) || 1, residualRate: Math.min(1, n(idx.residual) || 0.8) };

    const estimate = items.length ? {
      asOfDate: asOfDate || null,
      stdValue,
      items,
      penalty: {
        isResidential: true,
        areaForSmallTest: buildingType === "multi_unit" ? null : r2(totalAfter),
        ...(smallReduction ? { smallResidentialReduction: Math.min(0.5, n(smallReduction) / 100) } : {}),
        ...(aggravation ? { aggravation: Math.min(1, n(aggravation) / 100) } : {}),
      },
      fine: { priorPenaltyCount: Math.max(0, Math.round(n(priorCount) || 0)), priorPenaltyPaid: Math.max(0, Math.round(n(priorPaid) || 0)) },
      tax: {},
      parking: {
        unitIncreasingMajorRepair: unitIncrease,
        neighborhoodFacilityHousing: nfHousing,
        ...(requiredSlots ? { requiredSlots: Math.round(n(requiredSlots)) } : {}),
        ...(costPerSlot ? { costPerSlot: Math.round(n(costPerSlot)) } : {}),
      },
      ...(unpaid === "yes" && unpaidAmount ? { unpaidPenalties: Math.round(n(unpaidAmount)) } : {}),
    } : undefined;

    const form = mode === "save" && survey ? { ...snapshot(), confirmed: { ...confirmed, preview: new Date().toISOString() } } : snapshot();
    if (mode === "preview") {
      setBusy(true); setError("");
      try {
        setPreview(await api<{ eligibility: EligibilityResult | null; estimate: CaseEstimate | null }>("/api/estimate/preview", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eligibility, estimate }),
        }));
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
      return;
    }
    try {
      const data = survey
        ? await api<{ eligibility: EligibilityResult | null; estimate: CaseEstimate | null }>(`/api/cases/${survey.caseId}/survey`, {
            method: "PUT", headers: { "content-type": "application/json" },
            body: JSON.stringify({ eligibility, ...(estimate ? { estimate } : {}), building: { form } }),
          })
        : await api<{ eligibility: EligibilityResult | null; estimate: CaseEstimate | null }>("/api/estimate/preview", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eligibility, estimate }),
          });
      setResult(data);
      setLastInputs({ eligibility, estimate, form });
      if (survey) {
        setSavedAt(new Date().toLocaleTimeString("ko-KR")); setConfirmed(form.confirmed); setPreview(data); setSavedOk(true); survey.onSaved?.();
        return;
      }
      setStep(3);
      if (!survey) window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const updateViolation = (id: string, patch: Partial<Violation>) => setViolations((vs) => vs.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const forms = lookup?.prefill.forms;

  /* ── survey steps ── */
  const subTop = useRef<HTMLOListElement>(null);
  function goSub(i: number) {
    if (i === 4) { if (missing.length) return; void calculate("preview"); }
    setSub(i); setSavedOk(false);
    requestAnimationFrame(() => subTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function confirmStep() {
    const k = SURVEY_STEPS[sub]!.key;
    setConfirmed((c) => ({ ...c, [k]: new Date().toISOString() }));
    goSub(sub + 1);
  }
  const unconfirmed = SURVEY_STEPS.slice(0, 4).filter((x) => !confirmed[x.key]);
  function printSheet() {
    document.body.classList.add("print-sheet");
    const off = () => { document.body.classList.remove("print-sheet"); window.removeEventListener("afterprint", off); };
    window.addEventListener("afterprint", off);
    window.print();
  }

  /** 현장조사 결과서 미리보기 (인쇄용) */
  function surveySheet() {
    const est = preview?.estimate ?? null;
    const el = preview?.eligibility ?? null;
    const today = new Date().toLocaleDateString("ko-KR");
    const computed = stdMode !== "official" && stdMode !== "estimated";
    const bb = computed ? liveBreakdown(std, "housing", asOfDate) : null;
    return (
      <>
        <section className="card survey-sheet">
          <div className="sheet-head">
            <h2>특정건축물 현장조사 결과서 <small>(예비 산정)</small></h2>
            <p>{survey?.caseNo ? `${survey.caseNo} · ` : ""}{survey?.address}<br />작성일 {today}{survey?.officeName ? ` · ${survey.officeName}` : ""}</p>
          </div>

          <h3>1. 건축물</h3>
          <dl className="kv">
            <dt>유형</dt><dd>{buildingType ? TYPE_LABEL[buildingType] : "-"}{nfHousing ? " · 근린생활시설을 주택으로 사용" : ""}</dd>
            <dt>대장상 연면적</dt><dd>{fmtArea(n(legalTotal) || 0)} (주거 {fmtArea(n(legalResi) || 0)})</dd>
            <dt>위반 포함 연면적</dt><dd>{fmtArea(Math.round(totalAfter * 100) / 100)}</dd>
            <dt>2023.12.31 이전 완공</dt><dd>{completed === "yes" ? "예" : completed === "no" ? "아니오" : "확인 필요"}</dd>
          </dl>

          <h3>2. 위반 부분과 시가표준액</h3>
          <table className="t sheet-t">
            <thead><tr><th>내용</th><th>종류</th><th className="num">면적</th><th>구조 · 연도</th><th className="num">㎡당</th><th className="num">시가표준액</th></tr></thead>
            <tbody>
              {violationAreas.filter((v) => v.a > 0).map((v, i) => {
                const b = computed ? liveBreakdown(std, "housing", asOfDate, v) : null;
                const per = b ? b.perSqm : est?.stdValue.perSqm ?? 0;
                const st = b?.factors.find((x) => x.key === "structure");
                const rr = b?.factors.find((x) => x.key === "residual");
                return (
                  <tr key={v.id}>
                    <td>{v.label.trim() || `위반 ${i + 1}`}</td>
                    <td>{KIND_LABEL[v.kind].replace(/ \(.*\)$/, "")}</td>
                    <td className="num">{v.a.toLocaleString("ko-KR")}㎡</td>
                    <td>{st && rr ? <>{st.text} {st.index}{st.overridden ? "*" : ""}<br /><span className="small muted">{rr.text.split(" (")[0]} · 잔가율 {rr.index}{rr.overridden ? "*" : ""}</span></> : "-"}{itemHasOwn(v) ? <span className="pill">항목별</span> : null}</td>
                    <td className="num">{won(per)}</td>
                    <td className="num">{won(per * v.a)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {bb && (
            <>
              <h3>3. 시가표준액 산정 (건물 기준)</h3>
              <table className="t sheet-t">
                <thead><tr><th>항목</th><th>내용</th><th className="num">지수</th></tr></thead>
                <tbody>
                  {bb.factors.map((f) => (
                    <tr key={f.key}>
                      <td>{f.name}</td><td>{f.text}{f.overridden ? ` (표 ${f.table} → 직접 수정)` : ""}</td>
                      <td className="num">{f.key === "base" ? `${f.index.toLocaleString("ko-KR")}원` : f.index}</td>
                    </tr>
                  ))}
                  <tr><td colSpan={2}><strong>1㎡당 시가표준액</strong> <span className="small muted">(곱한 값, 천원 미만 절사)</span></td><td className="num"><strong>{won(bb.perSqm)}</strong></td></tr>
                </tbody>
              </table>
            </>
          )}
          {stdMode === "official" && <p>1㎡당 시가표준액 {won(n(official) || 0)} (확인한 값{officialYear ? `, ${officialYear}년` : ""})</p>}

          <h3>{bb ? "4" : "3"}. 대지·이행강제금</h3>
          <dl className="kv">
            <dt>적용 제외 구역</dt><dd>{zones.length ? zones.map((z) => `${ZONE_LABEL[z.zone]}${z.exceptionApplies ? "(예외 해당)" : ""}`).join(", ") : "없음"}</dd>
            <dt>도로 폭</dt><dd>{road ? `${road}m` : "-"}</dd>
            <dt>이행강제금</dt><dd>{priorCount || 0}회 · 합계 {won(n(priorPaid) || 0)}{unpaid === "yes" ? ` · 체납 ${won(n(unpaidAmount) || 0)}` : ""}</dd>
          </dl>

          <h3>{bb ? "5" : "4"}. 판정과 예상 부담금</h3>
          {busy && !preview && <p className="small muted">계산 중…</p>}
          {el && <p><strong>{VERDICT_TEXT[el.verdict].big}</strong>{el.findings.filter((f) => f.verdict !== "eligible").map((f) => <span key={f.code} className="small" style={{ display: "block" }}>· {f.message}</span>)}</p>}
          {est && (
            <table className="t sheet-t">
              <tbody>
                <tr><td>이행강제금 1회분</td><td className="num">{won(est.penaltyPerRound.total)}</td></tr>
                <tr><td>과태료 (1회분 × 5{est.fine.breakdown.priorPaidDeducted > 0 ? ` − 기납부 ${won(est.fine.breakdown.priorPaidDeducted)}` : ""})</td><td className="num">{won(est.fine.total)}</td></tr>
                <tr><td>취득세·지방교육세·농특세</td><td className="num">{won(est.tax.total)}</td></tr>
                <tr><td>부설주차장</td><td className="num">{est.parking.obligated ? won(est.parking.cost) : "해당 없음"}</td></tr>
                <tr><td><strong>합계</strong></td><td className="num"><strong>{won(est.total)}</strong></td></tr>
              </tbody>
            </table>
          )}

          <h3>{bb ? "6" : "5"}. 건축사 확인</h3>
          <table className="t sheet-t">
            <tbody>
              {SURVEY_STEPS.slice(0, 4).map((x) => (
                <tr key={x.key}><td>{x.title}</td><td>{confirmed[x.key] ? `확인 ${fmtTime(confirmed[x.key]!)}` : <span className="pill warn">확인 안 함</span>}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="sheet-sign">건축사 ____________________ (서명 또는 인)</p>
          <p className="small muted">예상 금액은 입력값으로 계산한 예비 산정이며, 최종 금액은 시·군·구청 부과로 정해집니다.</p>
        </section>

        <div className="actions no-print sv-confirm">
          <button className="btn ghost" onClick={() => goSub(3)}>이전</button>
          <button className="btn ghost" onClick={printSheet} disabled={!preview}>인쇄 / PDF 저장</button>
          <button className="btn" disabled={busy || unconfirmed.length > 0 || !preview} onClick={() => calculate("save")}>{busy ? "저장 중…" : savedOk ? "다시 저장" : "확인하고 저장"}</button>
        </div>
        {unconfirmed.length > 0 && <div className="note warn no-print">확인하지 않은 단계: {unconfirmed.map((x) => x.title).join(", ")} — 위 단계 표시를 눌러 확인해 주세요.</div>}
        {savedOk && (
          <div className="note ok no-print">
            현장조사를 저장했습니다{savedAt ? ` (${savedAt})` : ""}. 소유자 화면과 관리 화면에 이 금액이 표시됩니다.
            {survey?.next && <div style={{ marginTop: 10 }}><button className="btn" onClick={survey.next.run}>{survey.next.label}</button></div>}
          </div>
        )}
      </>
    );
  }

  /* ───────────────────────── render ───────────────────────── */
  return (
    <div>
      {!survey && <div className="steps no-print">
        {["1 주소", "2 건축물 정보", "3 자가진단 입력", "4 결과"].map((s, i) => (
          <span key={s} className={i === step ? "on" : i < step ? "done" : ""}>{s}</span>
        ))}
      </div>}

      {survey && step === 2 && (
        <ol className="sv-steps no-print" ref={subTop}>
          {SURVEY_STEPS.map((x, i) => (
            <li key={x.key} className={i === sub ? "on" : confirmed[x.key] ? "done" : ""}>
              <button type="button" onClick={() => goSub(i)} disabled={i === 4 && missing.length > 0}>
                <b>{confirmed[x.key] ? "✓" : i + 1}</b>{x.title}
                {confirmed[x.key] && <small>확인 {fmtTime(confirmed[x.key]!)}</small>}
              </button>
            </li>
          ))}
        </ol>
      )}
      {error && <div className="note bad no-print">오류: {error}</div>}

      {/* ── STEP 0 ── */}
      {step === 0 && (
        <section className="card">
          <h2>건물 주소를 검색하세요</h2>
          <p className="sub">도로명 또는 지번으로 검색합니다. 선택하면 건축물대장과 토지 정보를 자동으로 불러옵니다.</p>
          <form className="search" onSubmit={search}>
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 연남로5길 24 / 연남동 504-42" aria-label="주소" />
            <button className="btn" disabled={busy}>{busy ? "검색 중…" : "검색"}</button>
          </form>
          {rows && rows.length === 0 && <p className="sub" style={{ marginTop: 12 }}>검색 결과가 없습니다. 지번이나 도로명을 바꿔 보세요.</p>}
          {rows && rows.length > 0 && (
            <ul className="cands">
              {rows.map((r) => (
                <li key={r.parcel.pnu + r.candidate.roadAddr} onClick={() => pick(r)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && pick(r)}>
                  <div className="t">{r.candidate.roadAddr}{r.candidate.buildingName ? ` (${r.candidate.buildingName})` : ""}</div>
                  <div className="s">지번 {r.candidate.jibunAddr}{r.candidate.isMultiFamily ? " · 공동주택" : ""}</div>
                </li>
              ))}
            </ul>
          )}
          <p style={{ marginTop: 14 }}><button className="btn link" onClick={skipLookup}>주소 없이 직접 입력하기</button></p>
        </section>
      )}

      {/* ── STEP 1 ── */}
      {step === 1 && (
        <section className="card">
          <h2>건축물 정보</h2>
          <p className="sub">{picked?.candidate.roadAddr} · 지번 {picked?.candidate.jibunAddr}</p>
          {picked?.parcel.pnu && <ParcelMap key={picked.parcel.pnu} pnu={picked.parcel.pnu} address={picked.candidate.roadAddr} height={260} cad />}
          {busy && <p>건축물대장·토지 정보를 불러오는 중입니다… (5~10초)</p>}
          {lookup && forms && (
            <>
              <dl className="kv">
                <dt>주용도</dt><dd>{forms.mainPurpose ?? "-"}</dd>
                <dt>연면적 (대장)</dt><dd>{fmtArea(forms.legalFloorArea)}</dd>
                <dt>대지면적</dt><dd>{fmtArea(forms.siteArea)}</dd>
                <dt>구조</dt><dd>{forms.structure ?? "-"}</dd>
                <dt>층수</dt><dd>{forms.floors ?? "-"}</dd>
                <dt>세대 / 가구 / 호</dt><dd>{[forms.households, forms.families, forms.units].map((x) => x ?? "-").join(" / ")}</dd>
                <dt>사용승인일</dt><dd>{fmtDate(forms.useApprovalDate)}</dd>
                <dt>지역·지구</dt><dd>{forms.zoneText ?? "-"}</dd>
                {lookup.prefill.estimateHints.roadSide && (<><dt>도로접면</dt><dd>{lookup.prefill.estimateHints.roadSide}</dd></>)}
                {lookup.prefill.estimateHints.landPricePerSqm != null && (
                  <><dt>개별공시지가</dt><dd>{won(lookup.prefill.estimateHints.landPricePerSqm)}/㎡ ({lookup.prefill.estimateHints.landPriceYear}년)</dd></>
                )}
              </dl>
              {lookup.prefill.eligibility.unitExclusiveAreas?.length ? (
                <p className="sub" style={{ marginTop: 10 }}>세대별 전용면적 {lookup.prefill.eligibility.unitExclusiveAreas.length}세대를 불러왔습니다. 다음 단계에서 확인하세요.</p>
              ) : null}
              {lookup.prefill.reviewHints.length > 0 && (
                <div className="note warn"><strong>확인할 점</strong><ul>{lookup.prefill.reviewHints.map((h) => <li key={h}>{h}</li>)}</ul></div>
              )}
              <p style={{ fontSize: 12, color: "var(--faint)", margin: "10px 0 0" }}>
                조회: {Object.entries(lookup.sources).map(([k, s]) => `${SOURCE_LABEL[k] ?? k} ${s.status === "ok" ? "✓" : s.status === "empty" ? "없음" : "실패"}`).join(" · ")}
                {forms.registerDataDate ? ` · 대장 기준일 ${fmtDate(forms.registerDataDate)}` : ""}
              </p>
              <div className="note info">건축물대장은 <strong>허가받은(적법) 부분</strong>만 기록합니다. 불법 증축 등 위반 부분은 다음 단계에서 직접 입력합니다.</div>
            </>
          )}
          <div className="actions no-print">
            <button className="btn ghost" onClick={() => { setStep(0); setError(""); }}>다시 검색</button>
            <button className="btn" disabled={busy} onClick={() => { setError(""); setStep(2); }}>{lookup ? "이 정보로 자가진단" : "직접 입력으로 계속"}</button>
          </div>
        </section>
      )}

      {/* ── STEP 2 ── */}
      {step === 2 && (
        <>
          {(!survey || sub === 0) && <section className="card">
            <h2>건축물</h2>
            <p className="sub">{survey ? survey.address : picked ? picked.candidate.roadAddr : "주소 없이 직접 입력"} — 불러온 값은 고칠 수 있습니다.</p>
            {survey && (
              <div className="note info">
                <button className="btn small" type="button" disabled={busy} onClick={pullRegistry}>{busy ? "불러오는 중…" : "건축물대장·토지 정보 불러오기"}</button>
                <span style={{ marginLeft: 8 }}>대장상 적법 면적·세대별 전용면적·제외구역을 채웁니다 (입력한 위반 내용은 유지).</span>
                {lookup && <div className="small" style={{ marginTop: 6 }}>
                  {lookup.prefill.forms.mainPurpose ?? "-"} · 대장 연면적 {fmtArea(lookup.prefill.forms.legalFloorArea)} · 사용승인 {fmtDate(lookup.prefill.forms.useApprovalDate)}
                  {lookup.prefill.reviewHints.length > 0 && <ul>{lookup.prefill.reviewHints.map((h) => <li key={h}>{h}</li>)}</ul>}
                </div>}
              </div>
            )}
            <label className="f"><span>건축물 유형</span>
              <select value={buildingType} onChange={(e) => setBuildingType(e.target.value as BuildingType | "")}>
                <option value="">선택하세요</option>
                {(Object.keys(TYPE_LABEL) as BuildingType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <small>특별조치법 대상: 다세대주택, 단독주택, 다가구주택 (연립·아파트는 대상 아님)</small>
            </label>
            <div className="grid2">
              <Num label="연면적 — 대장상 적법 부분" unit="㎡" value={legalTotal} onChange={setLegalTotal} />
              <Num label="그중 주거용 면적" unit="㎡" value={legalResi} onChange={setLegalResi} hint="근린생활시설 등 비주거 부분 제외" />
            </div>
            <label className="f"><span>2023년 12월 31일 이전에 지금 모습으로 완공되었나요?</span>
              <Radio value={completed} onChange={setCompleted} options={[["yes", "예"], ["no", "아니오"], ["unknown", "모름"]]} />
              <small>항공사진·로드뷰 촬영일, 전입·임대차 기록 등으로 증빙합니다.</small>
            </label>
            {buildingType === "detached" && (
              <Num label="지자체 조례상 단독주택 면적 상한" unit="㎡, 165~330" value={detachedMax} onChange={setDetachedMax} hint="모르면 비워 두세요 (165㎡ 기준으로 판단, 초과 시 확인 필요로 표시)" />
            )}
            <label className="check"><input type="checkbox" checked={nfHousing} onChange={(e) => setNfHousing(e.target.checked)} />
              근린생활시설로 허가받았지만 실제로는 주택으로 쓰고 있음</label>
            {nfHousing && (
              <label className="f" style={{ marginLeft: 24 }}><span>2023.12.31 이전부터 주택으로 사용했나요?</span>
                <Radio value={nfSince} onChange={setNfSince} options={[["yes", "예"], ["no", "아니오"], ["unknown", "모름"]]} />
              </label>
            )}
          </section>}

          {(!survey || sub === 1) && <section className="card">
            <h2>위반 내용</h2>
            <p className="sub">허가 없이 늘리거나 바꾼 부분을 항목별로 적어 주세요. 대략적인 면적이어도 됩니다.</p>
            {violations.map((v, i) => (
              <div className="viol" key={v.id}>
                <div className="head">
                  <span>위반 {i + 1}</span>
                  {violations.length > 1 && <button className="btn link" onClick={() => setViolations((vs) => vs.filter((x) => x.id !== v.id))}>삭제</button>}
                </div>
                <div className="grid2">
                  <label className="f"><span>내용</span>
                    <input type="text" value={v.label} maxLength={100} placeholder="예: 옥탑 증축, 발코니 확장" onChange={(e) => updateViolation(v.id, { label: e.target.value })} />
                  </label>
                  <label className="f"><span>종류</span>
                    <select value={v.kind} onChange={(e) => updateViolation(v.id, { kind: e.target.value as Kind, createsFloorArea: e.target.value !== "other" })}>
                      {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </select>
                  </label>
                </div>
                <div className="grid2">
                  <Num label="면적" unit="㎡" value={v.area} onChange={(x) => updateViolation(v.id, { area: x })} />
                  {buildingType === "multi_unit" && units.length > 0 && (
                    <label className="f"><span>해당 세대</span>
                      <select value={v.unit} onChange={(e) => updateViolation(v.id, { unit: e.target.value })}>
                        <option value="">공용 부분 / 해당 없음</option>
                        {units.map((u) => <option key={u.unit} value={u.unit}>{u.unit}</option>)}
                      </select>
                      <small>세대 전용면적에 더해 85㎡ 초과 여부를 판단합니다</small>
                    </label>
                  )}
                </div>
                {stdMode === "computed" && <ItemStd v={v} std={std} usageFallback="housing" asOfDate={asOfDate} onChange={(p) => updateViolation(v.id, p)} />}
                <label className="check"><input type="checkbox" checked={v.residential} onChange={(e) => updateViolation(v.id, { residential: e.target.checked })} />주거용으로 사용하는 부분</label>
                <label className="check"><input type="checkbox" checked={v.createsFloorArea} onChange={(e) => updateViolation(v.id, { createsFloorArea: e.target.checked })} />바닥면적이 새로 생김 (증축) — 취득세 대상</label>
                <label className="check"><input type="checkbox" checked={v.previouslyPenalized} onChange={(e) => updateViolation(v.id, { previouslyPenalized: e.target.checked })} />이 위반으로 이행강제금을 낸 적이 있음</label>
              </div>
            ))}
            <button className="btn ghost small" onClick={() => setViolations((vs) => [...vs, newViolation()])}>+ 위반 항목 추가</button>

            {buildingType === "multi_unit" && (
              <>
                <h3>세대별 전용면적</h3>
                <table className="t">
                  <thead><tr><th>세대</th><th className="num">대장 전용면적(㎡)</th><th className="num">위반 포함(㎡)</th><th></th></tr></thead>
                  <tbody>
                    {units.map((u, i) => {
                      const after = unitAfter(u);
                      return (
                        <tr key={i}>
                          <td><input type="text" value={u.unit} maxLength={20} onChange={(e) => setUnits((us) => us.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} /></td>
                          <td className="num"><input type="number" min={0} step="any" value={u.legal} style={{ maxWidth: 110, textAlign: "right" }} onChange={(e) => setUnits((us) => us.map((x, j) => (j === i ? { ...x, legal: e.target.value } : x)))} /></td>
                          <td className="num">{after.toLocaleString("ko-KR")}{after > 85 && <span className="pill bad">85㎡ 초과</span>}</td>
                          <td><button className="btn link" onClick={() => setUnits((us) => us.filter((_, j) => j !== i))}>삭제</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setUnits((us) => [...us, { unit: `${us.length + 1}호`, legal: "" }])}>+ 세대 추가</button>
              </>
            )}
            <p className="sub" style={{ marginTop: 14, marginBottom: 0 }}>
              위반 포함 연면적 <strong>{totalAfter.toLocaleString("ko-KR")}㎡</strong> · 주거용 {Math.min(resiAfter, totalAfter).toLocaleString("ko-KR")}㎡
              {totalAfter > 0 && ` (${Math.round((Math.min(resiAfter, totalAfter) / totalAfter) * 1000) / 10}%)`}
            </p>
          </section>}

          {(!survey || sub === 3) && <section className="card">
            <h2>대지·이행강제금</h2>
            {zones.length > 0 && (
              <>
                <h3 style={{ marginTop: 0 }}>적용 제외 구역 (토지이용계획에서 확인)</h3>
                {zones.map((z, i) => (
                  <div key={z.zone} style={{ marginBottom: 6, fontSize: 14 }}>
                    <strong>{ZONE_LABEL[z.zone]}</strong> <span style={{ color: "var(--faint)" }}>{z.note}</span>
                    {ZONE_HAS_EXCEPTION.includes(z.zone) && (
                      <label className="check"><input type="checkbox" checked={z.exceptionApplies} onChange={(e) => setZones((zs) => zs.map((x, j) => (j === i ? { ...x, exceptionApplies: e.target.checked } : x)))} />
                        예외 해당 (구역 지정 전에 지었거나 사업에 지장 없음 등)</label>
                    )}
                    <button className="btn link" style={{ fontSize: 13 }} onClick={() => setZones((zs) => zs.filter((_, j) => j !== i))}>해당 없음 (삭제)</button>
                  </div>
                ))}
              </>
            )}
            <div className="grid2">
              <Num label="건물 앞 도로 폭" unit="m" value={road} onChange={setRoad} hint="모르면 비워 두세요. 3m 이상 필요" />
              <label className="f"><span>대지 사용 권리</span>
                <select value={landRight} onChange={(e) => setLandRight(e.target.value as typeof landRight)}>
                  <option value="owned">대지 소유</option>
                  <option value="consent">소유자 사용 동의</option>
                  <option value="public_land_ok">국공유지 사용 가능</option>
                  <option value="none">권리 없음</option>
                  <option value="unknown">모름</option>
                </select>
              </label>
            </div>
            <div className="grid2">
              <Num label="지금까지 이행강제금 부과 횟수" unit="회" value={priorCount} onChange={setPriorCount} />
              <Num label="지금까지 낸 이행강제금 합계" unit="원" value={priorPaid} onChange={setPriorPaid} hint="과태료(5회분)에서 빼 줍니다" />
            </div>
            <label className="f"><span>체납된 과태료·이행강제금이 있나요?</span>
              <Radio value={unpaid} onChange={setUnpaid} options={[["no", "없음"], ["yes", "있음"], ["unknown", "모름"]]} />
            </label>
            {unpaid === "yes" && <Num label="체납액" unit="원" value={unpaidAmount} onChange={setUnpaidAmount} hint="승인 전에 완납해야 합니다" />}
            <label className="check"><input type="checkbox" checked={unitIncrease} onChange={(e) => setUnitIncrease(e.target.checked)} />세대 수를 늘린 대수선이 있음 (주차장 특례 제외)</label>
          </section>}

          {(!survey || sub === 2) && <section className="card">
            <h2>시가표준액</h2>
            <p className="sub">과태료와 취득세는 건물 1㎡당 시가표준액으로 계산합니다. 정확한 값은 위택스나 시·군·구청 재산세 자료에서 확인할 수 있습니다.</p>
            <Radio value={stdMode === "estimated" ? "computed" : stdMode} onChange={setStdMode} options={[["computed", "지수표로 계산 (구조·용도·위치·연도 자동)"], ["official", "확인한 값 입력 (위택스·과세자료)"]]} />
            {stdMode === "computed" ? (
              <>
                <p className="small muted" style={{ margin: "10px 0 6px" }}>건축물대장·공시지가로 채운 값입니다. 내용(텍스트)을 바꾸면 지수가 표에서 다시 정해지고, 오른쪽 칸에 지수를 넣으면 그 값이 우선합니다. 위반 부분마다 구조·연도가 다르면 「위반 내용」에서 따로 고르세요.</p>
                <StdEditor std={std} setStd={setStd} asOfDate={asOfDate} usageFallback="housing" registerStructure={lookup?.prefill.forms.structure ?? null} />
              </>
            ) : stdMode === "official" ? (
              <div className="grid2" style={{ marginTop: 12 }}>
                <Num label="1㎡당 시가표준액" unit="원" value={official} onChange={setOfficial} />
                <Num label="그 값의 연도" unit="년" value={officialYear} onChange={setOfficialYear} placeholder="예: 2026" />
              </div>
            ) : (
              <div className="note warn" style={{ marginTop: 12 }}>
                예전에 지수 숫자로 저장한 값입니다 (구조 {idx.structure} · 용도 {idx.usage} · 위치 {idx.location} · 잔가율 {idx.residual}).{" "}
                <button type="button" className="btn link" onClick={() => setStdMode("computed")}>지수표 방식으로 바꾸기</button>
                <div className="grid3" style={{ marginTop: 10 }}>
                  <Num label="구조지수" value={idx.structure} onChange={(x) => setIdx({ ...idx, structure: x })} />
                  <Num label="용도지수" value={idx.usage} onChange={(x) => setIdx({ ...idx, usage: x })} />
                  <Num label="위치지수" value={idx.location} onChange={(x) => setIdx({ ...idx, location: x })} />
                  <Num label="잔가율" value={idx.residual} onChange={(x) => setIdx({ ...idx, residual: x })} hint="0~1" />
                </div>
              </div>
            )}
            <details>
              <summary>이행강제금·주차장·기준일 세부 설정</summary>
              <div className="grid3" style={{ marginTop: 10 }}>
                <Num label="조례 이행강제금 비율" value={ordinanceRate} onChange={setOrdinanceRate} hint="0.6~법정비율, 비우면 법정비율" />
                <Num label="소규모 주거 감경률" unit="%" value={smallReduction} onChange={setSmallReduction} hint="비우면 최대 50% 가정" />
                <Num label="영리·상습 가중률" unit="%" value={aggravation} onChange={setAggravation} />
              </div>
              <div className="grid3">
                <Num label="부설주차장 필요 대수" unit="대" value={requiredSlots} onChange={setRequiredSlots} />
                <Num label="대당 설치비용" unit="원" value={costPerSlot} onChange={setCostPerSlot} />
                <label className="f"><span>기준일 (신고 예정일)</span>
                  <input type="date" value={asOfDate} min="2026-12-17" max="2028-06-16" onChange={(e) => setAsOfDate(e.target.value)} />
                  <small>비우면 오늘 날짜</small>
                </label>
              </div>
            </details>
          </section>}

          {missing.length > 0 && (!survey || sub === 3) && <div className="note warn no-print">입력 필요: {missing.join(", ")}</div>}
          {!survey && (
            <div className="actions no-print">
              <button className="btn ghost" onClick={() => setStep(picked ? 1 : 0)}>이전</button>
              <button className="btn" disabled={busy || missing.length > 0} onClick={() => calculate()}>{busy ? "계산 중…" : "결과 보기"}</button>
            </div>
          )}
          {survey && sub < 4 && (
            <div className="actions no-print sv-confirm">
              {sub > 0 ? <button className="btn ghost" onClick={() => goSub(sub - 1)}>이전</button> : <span />}
              <span className="sv-confirm-note">{confirmed[SURVEY_STEPS[sub]!.key] ? `확인함 ${fmtTime(confirmed[SURVEY_STEPS[sub]!.key]!)}` : "이 단계 내용을 건축사가 확인합니다"}</span>
              <button className="btn" disabled={busy || (sub === 3 && missing.length > 0)} onClick={confirmStep}>
                {sub === 3 ? "확인하고 미리보기" : "확인하고 다음"}
              </button>
            </div>
          )}
          {survey && sub === 4 && surveySheet()}
        </>
      )}

      {/* ── STEP 3 ── */}
      {step === 3 && result && (
        <>
          {survey && <div className="note info no-print">현장조사 내용을 저장했습니다{savedAt ? ` (${savedAt})` : ""}. 소유자 화면과 관리 화면에 이 금액이 표시됩니다. <button className="btn link" onClick={() => setStep(2)}>입력 고치기</button></div>}
          {result.eligibility && (
            <div className={`verdict ${result.eligibility.verdict}`}>
              <div className="big">{VERDICT_TEXT[result.eligibility.verdict].big}</div>
              <div>{VERDICT_TEXT[result.eligibility.verdict].sub}</div>
            </div>
          )}

          <section className="card">
            <h2>건축물</h2>
            <dl className="kv">
              <dt>주소</dt><dd>{survey ? survey.address : picked ? `${picked.candidate.roadAddr} (지번 ${picked.candidate.jibunAddr})` : "직접 입력"}</dd>
              <dt>유형</dt><dd>{buildingType ? TYPE_LABEL[buildingType] : "-"}</dd>
              <dt>연면적 (위반 포함)</dt><dd>{fmtArea(Math.round(totalAfter * 100) / 100)} · 주거용 {fmtArea(Math.round(Math.min(resiAfter, totalAfter) * 100) / 100)}</dd>
              <dt>위반 면적 합계</dt><dd>{fmtArea(Math.round(addedTotal * 100) / 100)}</dd>
            </dl>
          </section>

          {result.eligibility && (
            <section className="card">
              <h2>적용대상 판단</h2>
              {result.eligibility.findings.length === 0 && (
                <p className="sub" style={{ margin: 0 }}>입력하신 내용으로는 완공 시점·주거 비율·면적·제외구역·도로·대지 권리 요건에 걸리는 항목이 없습니다.</p>
              )}
              <table className="t">
                <tbody>
                  {result.eligibility.findings.map((f) => (
                    <tr key={f.code}>
                      <td style={{ width: 92 }}>
                        <span className={`pill ${f.verdict === "eligible" ? "ok" : f.verdict === "ineligible" ? "bad" : "warn"}`} style={{ marginLeft: 0 }}>
                          {f.verdict === "eligible" ? "충족" : f.verdict === "ineligible" ? "부적합" : "확인 필요"}
                        </span>
                      </td>
                      <td>{f.message}<div style={{ color: "var(--faint)", fontSize: 12 }}>{f.basis}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.eligibility.excludedUnits.length > 0 && (
                <div className="note warn">
                  전용 85㎡를 넘어 대상에서 빠지는 세대: {result.eligibility.excludedUnits.join(", ")}
                  {violations.some((v) => result.eligibility!.excludedUnits.includes(v.unit)) &&
                    <div>이 세대의 위반 면적도 아래 예상 부담금에 포함되어 있습니다. 제외 세대의 처리는 건축사와 확인하세요.</div>}
                </div>
              )}
              {result.eligibility.conditions.length > 0 && (
                <div className="note info"><strong>승인 시 함께 갖춰야 할 조건</strong><ul>{result.eligibility.conditions.map((c) => <li key={c}>{c}</li>)}</ul></div>
              )}
            </section>
          )}

          {result.estimate ? (
            <section className="card">
              <h2>예상 부담금</h2>
              <p className="sub">
                1㎡당 시가표준액 {won(result.estimate.stdValue.perSqm)}
                {result.estimate.stdValue.estimated ? <span className="pill warn">추정</span> : <span className="pill ok">입력값</span>}
                {result.estimate.asOfDate ? ` · 기준일 ${result.estimate.asOfDate}` : ""}
              </p>
              <table className="t">
                <tbody>
                  <tr><td>이행강제금 1회분</td><td className="num" style={{ color: "var(--muted)" }}>{won(result.estimate.penaltyPerRound.total)}</td></tr>
                  <tr>
                    <td>과태료 (특정건축물법 제9조)
                      <div style={{ color: "var(--faint)", fontSize: 12 }}>
                        1회분 × 5 = {won(result.estimate.fine.breakdown.assessed)}
                        {result.estimate.fine.breakdown.priorPaidDeducted > 0 && ` − 기납부 ${won(result.estimate.fine.breakdown.priorPaidDeducted)}`}
                      </div>
                    </td>
                    <td className="num">{won(result.estimate.fine.total)}</td>
                  </tr>
                  <tr><td>취득세·지방교육세·농특세</td><td className="num">{won(result.estimate.tax.total)}</td></tr>
                  <tr><td>부설주차장</td><td className="num">{result.estimate.parking.obligated ? won(result.estimate.parking.cost) : "해당 없음"}</td></tr>
                  {result.estimate.unpaidPenalties > 0 && <tr><td>체납 이행강제금 (완납 필요)</td><td className="num">{won(result.estimate.unpaidPenalties)}</td></tr>}
                </tbody>
              </table>
              <div className="total"><span>합계 (추정)</span><span className="v">{won(result.estimate.total)}</span></div>
              <p style={{ fontSize: 12, color: "var(--faint)", margin: "6px 0 0" }}>설계·대행 수수료는 포함되지 않았습니다. 규칙 버전 {result.estimate.rulesVersion}</p>

              <details>
                <summary>계산 근거 보기</summary>
                <h3>이행강제금 1회분</h3>
                {result.estimate.penaltyPerRound.items.map((it) => <Lines key={it.item.id} lines={it.lines} />)}
                <h3>과태료</h3><Lines lines={result.estimate.fine.lines} />
                <h3>취득세 등</h3><Lines lines={result.estimate.tax.lines} />
                <h3>주차장</h3><Lines lines={result.estimate.parking.lines} />
                <h3>시가표준액</h3><Lines lines={[result.estimate.stdValue.line]} />
              </details>
              {result.estimate.warnings.length > 0 && (
                <div className="note warn"><strong>참고</strong><ul>{result.estimate.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
              )}
              <div className="note info" style={{ marginBottom: 0 }}>
                <strong>내는 시기</strong>: 과태료는 신고 후 시·군·구청이 부과합니다. 사전통지 기간에 자진 납부하면 최대 20% 감경, 사정에 따라 분할납부·납부유예를 신청할 수 있습니다 (질서위반행위규제법 제18조·제24조의3).
              </div>
            </section>
          ) : (
            <section className="card"><h2>예상 부담금</h2><p className="sub" style={{ margin: 0 }}>위반 면적을 입력하면 과태료·취득세를 계산합니다.</p></section>
          )}

          {!survey && <><section className="card no-print">
            <h2>다음 단계</h2>
            <p className="sub">결과는 입력하신 내용 기준의 참고용이며, 건축사 현장조사로 확정됩니다.</p>
            <div className="actions" style={{ justifyContent: "flex-start" }}>
              <button className="btn" onClick={() => window.print()}>결과 인쇄 / PDF 저장</button>
              <button className="btn ghost" onClick={() => setStep(2)}>입력 고치기</button>
              <button className="btn ghost" onClick={() => { setStep(0); setRows(null); setPicked(null); setLookup(null); setResult(null); setViolations([newViolation()]); }}>다른 건물 진단</button>
            </div>
          </section>
          <ApplyForm prefill={{
            parcel: picked?.parcel ?? null,
            address: picked ? `${picked.candidate.roadAddr} (지번 ${picked.candidate.jibunAddr})`.slice(0, 200) : "",
            buildingType,
            violationSummary: violationAreas.filter((v) => v.a > 0).map((v, i) => `${(v.label.trim() || `위반 ${i + 1}`)} ${KIND_LABEL[v.kind].replace(/ \(.*\)$/, "")} ${v.a}㎡`).join(", "),
            estViolationArea: addedTotal,
            completedByCutoff: completed,
            selfCheck: lastInputs ? { eligibility: lastInputs.eligibility, ...(lastInputs.estimate ? { estimate: lastInputs.estimate } : {}), form: lastInputs.form } : null,
          }} /></>}
        </>
      )}
    </div>
  );
}
