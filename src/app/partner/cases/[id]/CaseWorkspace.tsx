"use client";
import { FeeAnswerForm, FeeHistory } from "../../../_components/FeeTalk";
import type { FeeRequest } from "@/server/cases";
import { josa } from "@/josa";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BACK, FORWARD, nextStages, STAGE_LABEL, type Stage } from "@/domain/workflow";
import type { Me } from "@/server/me";
import { api, fmtDateTime, won } from "../../../_components/api";
import { CaseDocuments, type RegistryForms } from "../../../_components/CaseDocuments";
import { useOfficeSeal } from "../../../_components/OfficeSeal";
import type { OfficeInfo } from "../../../_components/StatutoryForms";
import { isDemoClient } from "@/demo/flag";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { EligibilityResult } from "@/domain/eligibility";
import type { CaseEstimate } from "@/domain/fees";
import SelfCheck from "../../../_components/SelfCheck";
import { formFromInputs, parseForm, type FormState } from "../../../_components/selfCheckForm";
import { StagePill } from "../../../_components/StageBar";
import CaseFiles, { type CaseFile } from "./CaseFiles";
import NotifyOwner from "./NotifyOwner";
import ParcelMap from "../../../_components/ParcelMap";
import PublicDataPanel, { type RegistryResult } from "../../../_components/PublicDataPanel";
import LegalizationPlan from "../../../_components/LegalizationPlan";
import { planToViolations } from "../../../_components/selfCheckForm";
import type { Plan } from "@/domain";
import { ARCHITECT_NEXT, JourneyStrip, NextSteps } from "../../../_components/Journey";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Detail {
  case: Json & { id: string; case_no: string; stage: Stage; address: string; locked: boolean; filed_at: string | null; office_id: string | null; intake: Json; building: Json; eligibility: Json | null; estimate_inputs: Json | null; estimate: Json | null };
  contact: { owner_name: string; owner_phone: string; owner_address: string | null } | null;
  contract: { fee_krw: number; scope: string; terms_version: string; architect_signed_at: string | null; citizen_signed_at: string | null } | null;
  files: CaseFile[];
  log: { at: string; action: string; detail: Json }[];
  feeRequests?: FeeRequest[];
}

const TERMS_VERSION = "2026-12-v1";
const DEFAULT_SCOPE = [
  "1. 현장조사 및 위반 부분 실측",
  "2. 현황도면(배치도·평면도·단면도) 작성",
  "3. 특정건축물 신고서 작성 및 관할 시·군·구 신고 대행",
  "4. 건축위원회 심의 대응 및 보완 요청 처리",
  "※ 과태료·취득세 등 공과금과 부설주차장 설치비는 용역비에 포함되지 않습니다.",
].join("\n");
const ACTION_LABEL: Record<string, string> = {
  case_submitted: "상담 접수", case_claimed: "건축사 수임", case_assigned: "사무소 배정", case_released: "수임 반환", application_submitted: "수임 신청", application_withdrawn: "수임 신청 취소", application_declined: "수임 신청 거절", contract_proposed: "계약 제안",
  contract_signed: "계약 서명", stage_changed: "단계 변경", survey_saved: "현장조사 저장", registry_pulled: "대장 조회",
  case_locked: "잠금", case_unlocked: "잠금 해제",
  offer_sent: "배정 요청", offer_declined: "배정 요청 거절", offer_cancelled: "배정 요청 취소",
  fee_change_requested: "보수 조정 요청", fee_change_answered: "보수 조정 답변",
};
const VERDICT: Record<string, string> = { eligible: "신고 대상", ineligible: "대상 아님", needs_review: "확인 필요" };
// claimed → contracted/submitted have dedicated flows (contract signing, release)
const allowedTargets = (stage: Stage, role: "architect" | "admin") =>
  nextStages(stage, role).filter((t) => t !== "claimed" && !(t === "contracted" && stage === "claimed") && !(stage === "claimed" && t === "submitted") && !(role === "architect" && t === "withdrawn"));

function initialForm(c: Detail["case"]): { form: FormState | null; from: string } {
  const fromBuilding = parseForm(c.building?.form);
  if (fromBuilding) return { form: fromBuilding, from: "저장된 현장조사" };
  if (c.eligibility?.input) return { form: formFromInputs(c.eligibility.input, c.estimate_inputs), from: "저장된 현장조사" };
  const sc = c.intake?.selfCheck?.input;
  const fromCitizen = parseForm(sc?.form) ?? (sc?.eligibility || sc?.estimate ? formFromInputs(sc.eligibility, sc.estimate) : null);
  // 현장조사 전에 적은 예비 양성화 내역이 있으면 위반 항목은 그것으로 (소유자 자가진단보다 우선)
  const plan = casePlan(c);
  if (plan?.items.length) {
    const base = fromCitizen ?? parseForm({ v: 1 })!;
    return { form: { ...base, violations: planToViolations(plan.items) }, from: fromCitizen ? "예비 양성화 내역·소유자 자가진단" : "예비 양성화 내역" };
  }
  if (fromCitizen) return { form: fromCitizen, from: "소유자 자가진단" };
  return { form: null, from: "" };
}

const casePlan = (c: Detail["case"]) => {
  const p = (c.building as { plan?: Plan } | null | undefined)?.plan;
  return p && Array.isArray(p.items) ? p : null;
};

function ContractBox({ d, canEdit, onDone }: { d: Detail; canEdit: boolean; onDone: () => void }) {
  const k = d.contract;
  const [editing, setEditing] = useState(!k);
  const [fee, setFee] = useState(k ? String(k.fee_krw) : "");
  const [vat, setVat] = useState<"incl" | "excl">("incl");
  const [scope, setScope] = useState(k?.scope ?? DEFAULT_SCOPE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reqs = d.feeRequests ?? [];
  const openReq = reqs.find((r) => r.status === "open");
  const feeNum = Math.round(Number(fee.replace(/[,\s원]/g, "")));
  const ok = Number.isFinite(feeNum) && feeNum > 0 && scope.trim().length >= 5;

  async function propose() {
    const vatLine = vat === "incl" ? "※ 용역비는 부가가치세 포함 금액입니다." : "※ 용역비는 부가가치세 별도입니다.";
    const fullScope = /부가가치세/.test(scope) ? scope.trim() : `${scope.trim()}\n${vatLine}`;
    if (k?.citizen_signed_at === null && k && !window.confirm("조건을 바꾸면 소유자가 다시 확인 후 서명해야 합니다. 계속할까요?")) return;
    setBusy(true); setError("");
    try {
      await api(`/api/cases/${d.case.id}/contract`, { body: { feeKrw: feeNum, scope: fullScope.slice(0, 2000), termsVersion: TERMS_VERSION } });
      setEditing(false); onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <section className="card">
      <h2>용역계약</h2>
      {k && !editing && (
        <>
          <dl className="kv">
            <dt>용역비</dt><dd><strong>{won(k.fee_krw)}</strong></dd>
            <dt>건축사 서명</dt><dd>{k.architect_signed_at ? fmtDateTime(k.architect_signed_at) : "-"}</dd>
            <dt>소유자 서명</dt><dd>{k.citizen_signed_at ? fmtDateTime(k.citizen_signed_at) : <span className="pill warn" style={{ marginLeft: 0 }}>서명 대기</span>}</dd>
          </dl>
          <div className="note info" style={{ whiteSpace: "pre-wrap" }}>{k.scope}</div>
          {!k.citizen_signed_at && <p className="small muted">소유자는 「내 접수」 화면에서 이 내용을 보고 서명합니다. 서명하면 단계가 「용역계약 체결」로 바뀝니다. 전화로 안내해 주세요.</p>}
          {canEdit && !k.citizen_signed_at && openReq && <FeeAnswerForm key={openReq.round} caseId={d.case.id} open={openReq} currentFee={k.fee_krw} onDone={onDone} />}
          {canEdit && !k.citizen_signed_at && <button className="btn small ghost" onClick={() => setEditing(true)}>조건 수정</button>}
          <FeeHistory requests={reqs.filter((r) => r !== openReq)} />
        </>
      )}
      {!k && !canEdit && <p className="muted" style={{ margin: 0 }}>아직 계약이 제안되지 않았습니다.</p>}
      {canEdit && editing && (
        <>
          <p className="sub">제안하면 건축사 서명으로 기록되고, 소유자 화면에 서명 요청이 표시됩니다.</p>
          {error && <div className="note bad">{error}</div>}
          <div className="grid2">
            <label className="f"><span>용역비 (원)</span>
              <input type="text" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="예: 2,200,000" />
              {ok && <small>{won(feeNum)}</small>}
            </label>
            <label className="f"><span>부가가치세</span>
              <select value={vat} onChange={(e) => setVat(e.target.value as "incl" | "excl")}><option value="incl">포함</option><option value="excl">별도</option></select>
            </label>
          </div>
          <label className="f"><span>업무 범위·조건</span><textarea value={scope} maxLength={1900} rows={7} onChange={(e) => setScope(e.target.value)} /></label>
          <div className="actions" style={{ justifyContent: "flex-end" }}>
            {k && <button className="btn ghost" onClick={() => setEditing(false)}>취소</button>}
            <button className="btn" disabled={busy || !ok} onClick={propose}>{busy ? "제안 중…" : "서명하고 계약 제안"}</button>
          </div>
        </>
      )}
    </section>
  );
}

export default function CaseWorkspace({ id }: { id: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSurvey, setShowSurvey] = useState(false);
  const [registry, setRegistry] = useState<RegistryResult | null>(null);
  const [justChanged, setJustChanged] = useState(false);
  const seal = useOfficeSeal(d?.case.office_id ?? null);
  const [surveyKey, setSurveyKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const [m, detail] = await Promise.all([api<Me>("/api/me"), api<Detail>(`/api/cases/${id}`)]);
      setMe(m); setD(detail); setError("");
    } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error && !d) return (
    <NextSteps tone="bad" title="사건을 열지 못했습니다" text={<p>{error} 담당 사무소·관리자만 열 수 있고, 로그인이 풀렸을 수도 있습니다.</p>}
      actions={[{ label: "다시 불러오기", onClick: () => { setError(""); load(); }, primary: true }, { label: "사건 목록", href: "/partner" }, { label: "다시 로그인", href: `/login?next=/partner/cases/${id}` }]} />
  );
  if (!d || !me) return <p className="muted">불러오는 중…</p>;
  if (!me.user) return (
    <NextSteps icon="assign" title="로그인이 필요합니다" text={<p>사건의 소유자 연락처와 계약은 담당 건축사사무소만 볼 수 있습니다.</p>}
      actions={[{ label: "로그인", href: `/login?next=/partner/cases/${id}`, primary: true }, { label: "처음 화면", href: "/" }]} />
  );

  const c = d.case;
  const isAdmin = me.role === "admin";
  const isMine = !!c.office_id && me.offices.some((o) => o.id === c.office_id);
  const role: "architect" | "admin" | null = isMine ? "architect" : isAdmin ? "admin" : null;
  const targets = role && (!c.locked || isAdmin) ? allowedTargets(c.stage, role) : [];
  const fwd = FORWARD[c.stage] && targets.includes(FORWARD[c.stage]!) ? FORWARD[c.stage]! : null;
  const backTo = BACK[c.stage] && targets.includes(BACK[c.stage]!) ? BACK[c.stage]! : null;
  const nextMain = fwd;
  const surveyOpen = isMine && !c.locked && ["claimed", "contracted", "surveying", "filed", "under_review", "fine_issued"].includes(c.stage);
  const init = initialForm(c);
  const sc = c.intake?.selfCheck?.result;
  const est = c.estimate as { total: number; fine: { total: number }; tax: { total: number }; stdValue: { perSqm: number; estimated: boolean } } | null;
  const elig = c.eligibility?.result as { verdict: string } | undefined;

  async function changeStage(to: Stage, opts: { note?: string; skipConfirm?: boolean } = {}) {
    let filedAt: string | undefined;
    if (to === "filed" && c.stage === "surveying") {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
      const v = window.prompt("시·군·구청 신고 접수일 (YYYY-MM-DD, 신고기간 2026-12-17 ~ 2028-06-16)", today < "2026-12-17" ? "2026-12-17" : today);
      if (!v) return;
      filedAt = v.trim();
    } else if (!opts.skipConfirm && !window.confirm(`${STAGE_LABEL[c.stage]} → ${josa(STAGE_LABEL[to], "으로/로")} 바꿉니다. 소유자 화면에도 바로 표시됩니다.`)) return;
    setBusy(true); setError("");
    try { await api(`/api/cases/${id}/stage`, { body: { to, ...(filedAt ? { filedAt } : {}), ...(opts.note ? { note: opts.note.slice(0, 500) } : {}) } }); await load(); setJustChanged(true); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  /** 이전 단계로: 사유를 남김 */
  function goBack() {
    if (!backTo) return;
    const why = window.prompt(`${STAGE_LABEL[c.stage]} → ${josa(STAGE_LABEL[backTo], "으로/로")} 되돌립니다.${c.stage === "filed" ? " 신고일도 지워집니다." : ""}\n되돌리는 사유를 적어 주세요 (기록에 남습니다).`, "");
    if (why === null) return;
    void changeStage(backTo, { note: why.trim() || "이전 단계로 되돌림", skipConfirm: true });
  }
  /** 확인하고 다음 단계로: 이 단계 할 일을 보여 주고 확인 */
  function confirmNext() {
    if (!fwd) return;
    const warn = c.stage === "surveying" && !est ? "\n\n⚠ 현장조사를 아직 저장하지 않았습니다." : "";
    const ok = window.confirm(`[이 단계 확인] ${STAGE_LABEL[c.stage]}\n${ARCHITECT_NEXT[c.stage] ?? ""}${warn}\n\n확인했으면 「${STAGE_LABEL[fwd]}」 단계로 넘깁니다. 소유자 화면에도 바로 표시됩니다.`);
    if (!ok) return;
    void changeStage(fwd, { skipConfirm: true, note: "건축사 확인 후 다음 단계" });
  }
  /** 수정: 이 단계에서 고칠 것을 엶 */
  const editTarget: { label: string; run: () => void } | null =
    c.stage === "claimed" && isMine ? { label: "계약 수정", run: () => document.getElementById("contract")?.scrollIntoView({ behavior: "smooth" }) }
    : surveyOpen && c.stage !== "claimed" ? { label: "현장조사 수정", run: () => { setSurveyKey((k) => k + 1); setShowSurvey(true); setTimeout(() => document.getElementById("survey")?.scrollIntoView({ behavior: "smooth" }), 50); } }
    : null;

  async function release() {
    if (!window.confirm("수임을 반환하면 이 사건은 다시 열린 요청으로 돌아가 다른 사무소에 배정될 수 있습니다.")) return;
    setBusy(true);
    try { await api(`/api/cases/${id}/release`, { body: {} }); window.location.href = "/partner"; }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }

  return (
    <>
      <p className="small"><Link href={isAdmin && !isMine ? "/admin" : "/partner"}>← 목록</Link></p>
      {error && <div className="note bad">{error}</div>}

      <section className="card">
        <div className="case" style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="top"><h2 style={{ margin: 0 }}>{c.case_no}</h2><span><StagePill stage={c.stage} />{c.locked && <span className="pill bad">잠금</span>}</span></div>
          <div className="addr">{c.address}</div>
          {typeof c.pnu === "string" && /^\d{19}$/.test(c.pnu) && <ParcelMap pnu={c.pnu} address={c.address} height={300} cad />}
          <JourneyStrip stage={c.stage} />
          {role && ARCHITECT_NEXT[c.stage] && <p className="case-next"><strong>할 일</strong> {c.locked ? "관리자가 잠근 사건입니다. 잠금이 풀리면 이어서 진행합니다." : ARCHITECT_NEXT[c.stage]}</p>}
        </div>
        <dl className="kv" style={{ marginTop: 10 }}>
          <dt>소유자</dt><dd>{d.contact ? <>{d.contact.owner_name} · <a href={`tel:${d.contact.owner_phone}`}>{d.contact.owner_phone}</a></> : "-"}</dd>
          {c.intake?.note && <><dt>소유자 메모</dt><dd style={{ whiteSpace: "pre-wrap" }}>{c.intake.note}</dd></>}
          {c.violation_summary && <><dt>위반 내용</dt><dd>{c.violation_summary}</dd></>}
          {sc && <><dt>소유자 자가진단</dt><dd>{sc.estimate ? won(sc.estimate.total) : "-"}{sc.eligibility ? ` · ${VERDICT[sc.eligibility.verdict] ?? ""}` : ""}</dd></>}
          {est && <><dt>현장조사 기준</dt><dd><strong>{won(est.total)}</strong> (과태료 {won(est.fine.total)} · 세금 {won(est.tax.total)}){elig ? ` · ${VERDICT[elig.verdict] ?? ""}` : ""}{est.stdValue.estimated && <span className="pill warn">시가표준액 추정</span>}</dd></>}
          {c.filed_at && <><dt>시·군·구청 신고일</dt><dd>{c.filed_at}</dd></>}
        </dl>
        {role && (!c.locked || isAdmin) && !["submitted", "withdrawn"].includes(c.stage) && (
          <div className="stagebar">
            <button className="btn ghost" disabled={busy || !backTo} onClick={goBack} title={backTo ? "" : c.stage === "contracted" || c.stage === "claimed" ? "계약 단계는 되돌릴 수 없습니다" : ""}>
              ← 이전 단계{backTo ? <small>{STAGE_LABEL[backTo]}</small> : null}
            </button>
            <button className="btn ghost" disabled={busy || !editTarget} onClick={() => editTarget?.run()}>수정{editTarget ? <small>{editTarget.label.replace(" 수정", "")}</small> : null}</button>
            <button className="btn" disabled={busy || !fwd} onClick={confirmNext}>
              확인하고 다음 단계 →{fwd ? <small>{STAGE_LABEL[fwd]}</small> : c.stage === "claimed" ? <small>소유자 서명 후 자동</small> : null}
            </button>
          </div>
        )}
        {(targets.some((t) => t === "rejected" || t === "withdrawn") || (isMine && c.stage === "claimed")) && (
          <div className="actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
            {targets.filter((t) => t === "rejected" || t === "withdrawn").map((t) => (
              <button key={t} className="btn small danger" disabled={busy} onClick={() => changeStage(t)}>{t === "rejected" ? "반려 처리" : "철회 처리"}</button>
            ))}
            {isMine && c.stage === "claimed" && <button className="btn small ghost" disabled={busy} onClick={release}>수임 반환</button>}
          </div>
        )}
        {c.stage === "claimed" && <p className="small muted" style={{ marginBottom: 0 }}>「용역계약 체결」은 아래에서 계약을 제안하고 소유자가 서명하면 자동으로 넘어갑니다.</p>}
        {role && d.contact && !["submitted", "withdrawn"].includes(c.stage) && (
          <NotifyOwner key={c.stage} phone={d.contact.owner_phone} ownerName={d.contact.owner_name} caseNo={c.case_no} stage={c.stage}
            officeName={me.offices.find((o) => o.id === c.office_id)?.name} filedAt={c.filed_at} highlight={justChanged} />
        )}
      </section>

      {(c.stage === "claimed" || d.contract) && <div id="contract"><ContractBox d={d} canEdit={isMine && c.stage === "claimed" && !c.locked} onDone={load} /></div>}

      {role && (
        <PublicDataPanel caseId={c.id} canLoad={surveyOpen} onLoaded={setRegistry}>
          <LegalizationPlan key={`${c.id}:${casePlan(c)?.updatedAt ?? ""}:${est ? "m" : ""}`} caseId={c.id} before={registry?.bundle?.before ?? null} plan={casePlan(c)}
            survey={parseForm(c.building?.form) ?? (c.eligibility?.input ? formFromInputs(c.eligibility.input, c.estimate_inputs) : null)} canEdit={surveyOpen} onSaved={load}
            onOpenSurvey={() => { setSurveyKey((k) => k + 1); setShowSurvey(true); setTimeout(() => document.getElementById("survey")?.scrollIntoView({ behavior: "smooth" }), 50); }} />
        </PublicDataPanel>
      )}

      <section className="card">
        <h2>현장조사·부담금</h2>
        {surveyOpen ? (
          showSurvey ? (
            <p className="sub" style={{ margin: 0 }}>{init.from ? `${init.from} 내용으로 채웠습니다. ` : ""}건축물 → 위반 부분 → 시가표준액 → 대지·이력 순서로 단계마다 확인하고, 마지막에 결과서를 미리 보고 저장·출력합니다.{" "}
              <button className="btn link" onClick={() => setShowSurvey(false)}>닫기</button></p>
          ) : (
            <>
              <p className="sub">{est ? "저장된 현장조사가 있습니다." : init.from ? `${init.from} 내용을 바탕으로 시작합니다.` : registry ? "위에서 불러온 공공자료로 입력칸을 채워 시작합니다." : "위에서 공공자료를 먼저 불러오거나 직접 입력하세요."}</p>
              <button className="btn" onClick={() => { setSurveyKey((k) => k + 1); setShowSurvey(true); }}>{est ? "현장조사 고치기" : "현장조사 입력"}</button>
            </>
          )
        ) : (
          <p className="sub" style={{ margin: 0 }}>{c.locked ? "잠긴 사건입니다." : isMine ? "이 단계에서는 현장조사를 고칠 수 없습니다." : "담당 사무소만 입력할 수 있습니다."}</p>
        )}
      </section>
      <div id="survey" />
      {surveyOpen && showSurvey && (
        <SelfCheck key={surveyKey} survey={{
          caseId: c.id, address: c.address, initial: init.form, onSaved: load, caseNo: c.case_no, seal, registry,
          officeName: me.offices.find((o) => o.id === c.office_id)?.name,
          next: nextMain ? { label: `${STAGE_LABEL[nextMain]} 단계로 넘기기`, run: () => changeStage(nextMain) } : undefined,
        }} />
      )}

      {role && (
        <CaseDocuments
          form={init.form} eligibility={(c.eligibility?.result as EligibilityResult | undefined) ?? null} estimate={(c.estimate as CaseEstimate | null) ?? null}
          meta={{ caseNo: c.case_no, address: c.address, officeName: me.offices.find((o) => o.id === c.office_id)?.name }}
          owner={d.contact ? { name: d.contact.owner_name, phone: d.contact.owner_phone, address: d.contact.owner_address } : null}
          files={d.files} filedAt={c.filed_at}
          seal={seal} caseId={c.id}
          loadOffice={async () => {
            const ov = await api<{ offices: OfficeInfo[] & { id: string }[] }>("/api/partner/overview");
            return (ov.offices as (OfficeInfo & { id: string })[]).find((o) => o.id === c.office_id) ?? null;
          }}
          loadPhotos={async () => {
            if (isDemoClient()) return [];
            const sb = supabaseBrowser();
            const ph = d.files.filter((f) => f.kind === "site_photo" && (f.mime_type ?? "").startsWith("image/")).slice(0, 10);
            const out: { url: string; name: string }[] = [];
            for (const f of ph) { const r = await sb.storage.from("case-files").createSignedUrl(f.storage_path, 3600); if (r.data) out.push({ url: r.data.signedUrl, name: f.file_name }); }
            return out;
          }}
          loadRegistry={async () => (await api<{ prefill: { forms: RegistryForms } }>(`/api/cases/${c.id}/registry`, { body: {} })).prefill.forms}
        />
      )}

      <CaseFiles caseId={c.id} files={d.files} myUserId={me.user.id} locked={c.locked} onChanged={load} />

      <section className="card">
        <h2>기록</h2>
        <table className="t"><tbody>
          {d.log.map((l, i) => (
            <tr key={i}>
              <td style={{ width: 170 }} className="small muted">{fmtDateTime(l.at)}</td>
              <td>{ACTION_LABEL[l.action] ?? l.action}
                {l.detail?.to && <span className="muted small"> → {STAGE_LABEL[l.detail.to as Stage] ?? l.detail.to}</span>}
                {l.detail?.back === true && <span className="pill warn">되돌림</span>}
                {typeof l.detail?.note === "string" && l.detail.note && <div className="small muted">사유·메모: {l.detail.note}</div>}
                {l.detail?.fee_krw != null && <span className="muted small"> · {won(l.detail.fee_krw)}</span>}
              </td>
            </tr>
          ))}
          {d.log.length === 0 && <tr><td className="muted">기록이 없습니다.</td></tr>}
        </tbody></table>
      </section>
    </>
  );
}
