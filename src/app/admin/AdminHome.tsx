"use client";
import { josa } from "@/josa";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { nextStages, STAGE_LABEL, STAGES, type Stage } from "@/domain/workflow";
import { api, fmtDateTime, won } from "../_components/api";
import { StagePill } from "../_components/StageBar";
import OfficeDocs from "../_components/OfficeDocs";
import { JourneyMini, NextSteps, StageFilter, stageFilterMatch, type StageFilterValue } from "../_components/Journey";
import { PARTNER_TERMS_VERSION } from "@/partnerTerms";

type Setting = { key: string; value: boolean | string; description: string; updated_at: string };
type Office = {
  id: string; name: string; representative_name: string; architect_license_no: string; office_reg_no: string;
  address: string | null; phone: string | null; service_sigungu: string[]; status: "pending" | "approved" | "suspended";
  dispatch_enabled: boolean; created_at: string; intro: string | null; is_operator: boolean;
  partner_terms_version: string | null; partner_terms_accepted_at: string | null;
};
type Application = { id: string; case_id: string; office_id: string; note: string | null; est_fee_krw: number | null; earliest_visit: string | null; status: string; created_at: string };
type Offer = { id: string; case_id: string; office_id: string; note: string | null; expires_at: string; status: "pending" | "accepted" | "declined" | "expired" | "cancelled"; created_at: string; decided_at: string | null; decline_reason: string | null };
type OpenFeeRequest = { case_id: string; round: number; requested_fee_krw: number | null; created_at: string };
/** 대기 중이어도 기한이 지났으면 만료로 봄 (DB는 수락할 때 기한을 다시 확인) */
const offerState = (f: Offer) => (f.status === "pending" && new Date(f.expires_at).getTime() < Date.now() ? "expired" : f.status);
type Case = {
  id: string; case_no: string; stage: Stage; address: string; sigungu: string | null; building_type: string | null;
  violation_summary: string | null; est_violation_area: number | null; completed_by_cutoff: string | null;
  intake: { note?: string | null; selfCheck?: { result?: { eligibility?: { verdict: string } | null; estimate?: { total: number } | null } } };
  locked: boolean; submitted_anonymously: boolean; created_at: string; office_id: string | null;
  offices: { name: string } | null; case_contacts: { owner_name: string; owner_phone: string } | null;
  contracts: { citizen_signed_at: string | null } | null;
};
type Data = { settings: Setting[]; offices: Office[]; cases: Case[]; applications: Application[]; offers: Offer[]; feeRequests: OpenFeeRequest[] };

const SETTING_LABEL: Record<string, string> = {
  office_auto_approve: "건축사사무소 자동 승인",
  office_auto_dispatch: "자동 승인 시 바로 수임 허용",
  link_anonymous_cases_on_login: "비로그인 접수 사건을 로그인 계정으로 옮기기 허용",
  case_auto_assign: "상담 요청 자동 배정",
};
const NUMBER_SETTING: Record<string, { label: string; unit: string; min: number; max: number }> = {
  offer_response_hours: { label: "배정 요청 수락 기한", unit: "시간", min: 1, max: 720 },
  fee_change_max_requests: { label: "보수 조정 요청 횟수 (사건당, 0 = 제한 없음)", unit: "회", min: 0, max: 20 },
};

function NumberSetting({ s, busy, act }: { s: Setting; busy: string; act: (k: string, fn: () => Promise<unknown>) => void }) {
  const meta = NUMBER_SETTING[s.key]!;
  const [v, setV] = useState(String(s.value));
  return (
    <div className="toggle">
      <div><strong>{meta.label}</strong><div className="d">{s.description}</div></div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
        <input type="number" min={meta.min} max={meta.max} value={v} onChange={(e) => setV(e.target.value)} style={{ width: 80, padding: "5px 6px" }} aria-label={meta.label} />
        <span className="small muted">{meta.unit}</span>
        <button className="btn small ghost" disabled={!!busy || v === String(s.value) || v === ""}
          onClick={() => act(s.key, () => api("/api/admin/settings", { body: { key: s.key, value: Number(v) } }))}>저장</button>
      </div>
    </div>
  );
}
const TYPE: Record<string, string> = { multi_unit: "다세대", multi_household: "다가구", detached: "단독" };
const VERDICT: Record<string, string> = { eligible: "대상", ineligible: "비대상", needs_review: "확인 필요" };
// claimed / contracted happen only through claim and contract signing
// claimed → submitted goes through the office's release, not a stage change
const ADMIN_TARGETS = (s: Stage) => nextStages(s, "admin").filter((t) => t !== "claimed" && !(t === "contracted" && s === "claimed") && !(s === "claimed" && t === "submitted"));

/** 배정 대기·계약 전 사건의 배정 패널: 신청한 사무소, 운영 사무소, 다른 승인 사무소 */
function AssignPanel({ c, apps, offers, offices, busy, act }: { c: Case; apps: Application[]; offers: Offer[]; offices: Office[]; busy: string; act: (k: string, fn: () => Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState("");
  const byId = new Map(offices.map((o) => [o.id, o]));
  const operator = offices.find((o) => o.is_operator && o.status === "approved");
  const others = offices.filter((o) => o.status === "approved" && o.id !== c.office_id && !apps.some((a) => a.office_id === o.id));
  const pendingOffer = offers.find((f) => offerState(f) === "pending");
  const pastOffers = offers.filter((f) => f !== pendingOffer && offerState(f) !== "accepted").slice(0, 3);
  /** 신청 안 한 사무소: 미배정 사건은 '배정 요청'(사무소가 수락해야 배정), 이미 배정된 사건의 재배정은 바로 */
  const request = (officeId: string) => {
    const name = byId.get(officeId)?.name ?? "";
    const note = window.prompt(`${name}에 배정을 요청합니다. 사무소가 수락하면 배정되고 소유자 연락처가 열립니다.\n사무소에 보낼 메모 (선택)`, "");
    if (note === null) return;
    act(c.id, () => api(`/api/admin/cases/${c.id}/offer`, { body: { officeId, ...(note.trim() ? { note: note.trim() } : {}) } }));
  };
  const assign = (officeId: string) => {
    const name = byId.get(officeId)?.name ?? "";
    const msg = c.office_id ? `${josa(c.case_no, "을/를")} ${c.offices?.name}에서 ${josa(name, "으로/로")} 재배정합니다. 이전 사무소가 낸 계약 제안은 지워집니다.` : `${josa(c.case_no, "을/를")} ${name}에 배정합니다. 그 사무소에 소유자 연락처가 열립니다.`;
    if (window.confirm(msg)) act(c.id, () => api(`/api/admin/cases/${c.id}/assign`, { body: { officeId } }));
  };
  return (
    <div>
      {c.offices?.name ?? <span className="muted">미배정</span>}
      {apps.length > 0 && <div><span className="pill warn" style={{ marginLeft: 0 }}>신청 {apps.length}</span></div>}
      {pendingOffer && <div><span className="pill" style={{ marginLeft: 0 }}>요청 중: {byId.get(pendingOffer.office_id)?.name ?? "?"}</span></div>}
      <div><button className="btn link small" onClick={() => setOpen(!open)}>{open ? "닫기" : c.office_id ? "재배정" : "배정"}</button></div>
      {open && (
        <div className="assign">
          {pendingOffer && (
            <div className="row">
              <div className="small">
                <strong>{byId.get(pendingOffer.office_id)?.name ?? "?"}</strong> <span className="pill">수락 대기</span>
                <div className="muted">요청 {fmtDateTime(pendingOffer.created_at)} · 기한 {fmtDateTime(pendingOffer.expires_at)}</div>
                {pendingOffer.note && <div style={{ whiteSpace: "pre-wrap" }}>{pendingOffer.note}</div>}
              </div>
              <button className="btn small ghost" disabled={!!busy} onClick={() => { if (window.confirm("배정 요청을 취소합니다.")) act(pendingOffer.id, () => api(`/api/admin/offers/${pendingOffer.id}/cancel`, { body: {} })); }}>요청 취소</button>
            </div>
          )}
          {pastOffers.map((f) => (
            <div className="row small muted" key={f.id}>
              {byId.get(f.office_id)?.name ?? "?"} · {{ declined: "거절", expired: "기한 지남", cancelled: "취소", pending: "", accepted: "" }[offerState(f)]} {f.decided_at ? fmtDateTime(f.decided_at) : fmtDateTime(f.expires_at)}
              {f.decline_reason && <> · &ldquo;{f.decline_reason}&rdquo;</>}
            </div>
          ))}
          {apps.map((a) => {
            const o = byId.get(a.office_id);
            return (
              <div className="row" key={a.id}>
                <div className="small">
                  <strong>{o?.name ?? "?"}</strong>{o?.is_operator && <span className="pill ok">운영</span>}
                  <div className="muted">{fmtDateTime(a.created_at)}{a.est_fee_krw != null ? ` · 예상 ${won(a.est_fee_krw)}` : ""}{a.earliest_visit ? ` · 방문 ${a.earliest_visit}~` : ""}</div>
                  {a.note && <div style={{ whiteSpace: "pre-wrap" }}>{a.note}</div>}
                  {o?.service_sigungu.length ? <div className="muted">지역 {o.service_sigungu.join(", ")}</div> : null}
                </div>
                <div style={{ whiteSpace: "nowrap" }}>
                  <button className="btn small" disabled={!!busy} onClick={() => assign(a.office_id)}>배정</button>{" "}
                  <button className="btn small ghost" disabled={!!busy} onClick={() => { if (window.confirm(`${o?.name}의 신청을 거절합니다.`)) act(a.id, () => api(`/api/admin/applications/${a.id}/decline`, { body: {} })); }}>거절</button>
                </div>
              </div>
            );
          })}
          {operator && operator.id !== c.office_id && !apps.some((a) => a.office_id === operator.id) && (
            <div className="row"><div className="small"><strong>{operator.name}</strong><span className="pill ok">운영</span><div className="muted">우리 사무소가 직접 맡기</div></div>
              <button className="btn small" disabled={!!busy} onClick={() => assign(operator.id)}>배정</button></div>
          )}
          <div className="row">
            <select value={other} onChange={(e) => setOther(e.target.value)} style={{ padding: "5px 6px", fontSize: 13 }} aria-label="다른 사무소">
              <option value="">신청 안 한 다른 사무소…</option>
              {others.filter((o) => !o.is_operator).map((o) => <option key={o.id} value={o.id}>{o.name}{o.dispatch_enabled ? "" : " (수임 중지)"}</option>)}
            </select>
            {c.office_id
              ? <button className="btn small ghost" disabled={!!busy || !other} onClick={() => assign(other)}>재배정</button>
              : <button className="btn small ghost" disabled={!!busy || !other} onClick={() => request(other)} title="사무소가 수락하면 배정됩니다">배정 요청</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminHome() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState<"login" | "admin" | null>(null);
  const [filter, setFilter] = useState<StageFilterValue>("open");
  const [busy, setBusy] = useState("");
  const [docsFor, setDocsFor] = useState("");

  const load = () => api<Data>("/api/admin/overview").then((d) => { setData(d); setError(""); }).catch((e: Error & { code?: string }) => {
    if (e.code === "auth_required") setDenied("login"); else if (e.code === "admin_only") setDenied("admin"); else setError(e.message);
  });
  useEffect(() => { load(); }, []);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setError("");
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  const cases = useMemo(() => {
    if (!data) return [];
    return data.cases.filter((c) => stageFilterMatch(c.stage, filter));
  }, [data, filter]);

  if (denied === "login") return (
    <NextSteps icon="assign" title="관리자 로그인이 필요합니다" text={<p>상담 배정과 참여 사무소 승인은 관리자만 할 수 있습니다.</p>}
      actions={[{ label: "로그인", href: "/login?next=/admin", primary: true }, { label: "화면 미리 보기 (데모)", href: "/demo" }, { label: "처음 화면", href: "/" }]} />
  );
  if (denied === "admin") return (
    <NextSteps tone="bad" title="관리자 계정이 아닙니다" text={<p>이 계정으로는 관리 화면을 볼 수 없습니다. 건축사사무소 화면이나 내 접수를 이용하세요.</p>}
      actions={[{ label: "건축사 화면", href: "/partner", primary: true }, { label: "내 접수", href: "/my" }, { label: "다른 계정으로 로그인", href: "/login?next=/admin" }]} />
  );
  if (!data) return error ? (
    <NextSteps tone="bad" title="관리 화면을 불러오지 못했습니다" text={<p>{error}</p>}
      actions={[{ label: "다시 불러오기", onClick: () => { setError(""); load(); }, primary: true }, { label: "처음 화면", href: "/" }]} />
  ) : <p className="muted">불러오는 중…</p>;
  const pending = data.offices.filter((o) => o.status === "pending").length;
  const waiting = data.cases.filter((c) => c.stage === "submitted").length;
  const termsVersion = (data.settings.find((x) => x.key === "partner_terms_version")?.value as string | undefined) ?? "";
  const hasOperator = data.offices.some((o) => o.is_operator);

  return (
    <>
      {error && <div className="note bad">{error}</div>}
      <p className="sub">배정 대기 상담 <strong>{waiting}</strong>건 · 수임 신청 <strong>{data.applications.length}</strong>건 · 배정 요청 수락 대기 <strong>{data.offers.filter((f) => offerState(f) === "pending").length}</strong>건 · 보수 조정 요청 <strong>{data.feeRequests.length}</strong>건 · 승인 대기 사무소 <strong>{pending}</strong>곳</p>
      {!hasOperator && <div className="note warn">운영 사무소가 지정되지 않았습니다. 대표 건축사 사무소를 등록·승인한 뒤 아래 사무소 목록에서 &lsquo;운영 사무소로 지정&rsquo;을 누르세요.</div>}
      {termsVersion && termsVersion !== PARTNER_TERMS_VERSION && <div className="note bad">DB의 참여 약관 버전({termsVersion})과 화면의 약관 버전({PARTNER_TERMS_VERSION})이 다릅니다. 개발자에게 알려 주세요.</div>}

      <section className="card">
        <h2>사건 ({cases.length})</h2>
        <div className="actions" style={{ justifyContent: "flex-start", marginBottom: 10 }}>
          <StageFilter stages={data.cases.map((c) => c.stage)} value={filter} onChange={setFilter} />
          <button className="btn small ghost" onClick={load}>새로고침</button>
        </div>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>접수</th><th>단계</th><th>건물</th><th>소유자</th><th>자가진단</th><th>담당</th><th></th></tr></thead>
            <tbody>
              {cases.map((c) => {
                const sc = c.intake.selfCheck?.result;
                const targets = ADMIN_TARGETS(c.stage);
                return (
                  <tr key={c.id}>
                    <td style={{ whiteSpace: "nowrap" }}><Link href={`/partner/cases/${c.id}`}><strong>{c.case_no}</strong></Link><div className="small muted">{fmtDateTime(c.created_at)}</div>{c.submitted_anonymously && <span className="pill" style={{ marginLeft: 0 }}>비로그인</span>}</td>
                    <td><StagePill stage={c.stage} />{c.locked && <span className="pill bad">잠금</span>}<JourneyMini stage={c.stage} /></td>
                    <td style={{ minWidth: 220 }}>
                      {c.address}
                      <div className="small muted">{[c.building_type && TYPE[c.building_type], c.est_violation_area != null && `위반 ${c.est_violation_area}㎡`, c.completed_by_cutoff === "no" && "2024년 이후 완공"].filter(Boolean).join(" · ")}</div>
                      {c.violation_summary && <div className="small muted">{c.violation_summary}</div>}
                      {c.intake.note && <div className="small" style={{ whiteSpace: "pre-wrap" }}>메모: {c.intake.note}</div>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{c.case_contacts ? <>{c.case_contacts.owner_name}<div><a href={`tel:${c.case_contacts.owner_phone}`}>{c.case_contacts.owner_phone}</a></div></> : "-"}</td>
                    <td className="num">{sc?.estimate ? won(sc.estimate.total) : "-"}{sc?.eligibility && <div className="small muted">{VERDICT[sc.eligibility.verdict]}</div>}</td>
                    <td style={{ minWidth: 120 }}>
                      {(c.stage === "submitted" || (c.stage === "claimed" && !c.contracts?.citizen_signed_at)) && !c.locked
                        ? <AssignPanel c={c} apps={data.applications.filter((x) => x.case_id === c.id)} offers={data.offers.filter((x) => x.case_id === c.id)} offices={data.offices} busy={busy} act={act} />
                        : c.offices?.name ?? <span className="muted">미배정</span>}
                      {(() => { const r = data.feeRequests.find((x) => x.case_id === c.id); return r ? <div><span className="pill warn" style={{ marginLeft: 0 }}>보수 조정 요청{r.requested_fee_krw != null ? ` ${won(r.requested_fee_krw)}` : ""}</span></div> : null; })()}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {targets.length > 0 && (
                        <select value="" disabled={!!busy} style={{ maxWidth: 140, padding: "5px 6px", fontSize: 13 }} onChange={(e) => {
                          const to = e.target.value as Stage;
                          if (!to) return;
                          let filedAt: string | undefined;
                          if (to === "filed") {
                            const v = window.prompt("시·군·구청 신고 접수일 (YYYY-MM-DD)", new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()));
                            if (!v) return; filedAt = v.trim();
                          } else if (!window.confirm(`${c.case_no}: ${STAGE_LABEL[c.stage]} → ${josa(STAGE_LABEL[to], "으로/로")} 바꿉니다.`)) return;
                          act(c.id, () => api(`/api/cases/${c.id}/stage`, { body: { to, ...(filedAt ? { filedAt } : {}) } }));
                        }}>
                          <option value="">단계 변경…</option>
                          {targets.map((t) => <option key={t} value={t}>{STAGE_LABEL[t]}</option>)}
                        </select>
                      )}
                      <div><button className="btn link small" disabled={!!busy} onClick={() => act(c.id, () => api(`/api/admin/cases/${c.id}/lock`, { body: { locked: !c.locked } }))}>{c.locked ? "잠금 해제" : "잠금"}</button></div>
                    </td>
                  </tr>
                );
              })}
              {cases.length === 0 && <tr><td colSpan={7} className="muted">해당하는 사건이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>건축사사무소 ({data.offices.length})</h2>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>사무소</th><th>자격·신고번호</th><th>연락처·지역</th><th>상태</th><th></th></tr></thead>
            <tbody>
              {data.offices.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.name}</strong>{o.is_operator && <span className="pill ok">운영</span>}<div className="small muted">대표 {o.representative_name} · {fmtDateTime(o.created_at)}</div>
                    {o.intro && <div className="small">{o.intro}</div>}
                    {!o.is_operator && <div className="small muted">약관 {o.partner_terms_version === termsVersion ? "동의" : "미동의"}</div>}
                    <button className="btn link small" onClick={() => setDocsFor(docsFor === o.id ? "" : o.id)}>{docsFor === o.id ? "서류 닫기" : "자격 서류 보기"}</button>
                    {docsFor === o.id && <div className="assign"><OfficeDocs officeId={o.id} readOnly /></div>}</td>
                  <td className="small">자격 {o.architect_license_no}<div>신고 {o.office_reg_no}</div></td>
                  <td className="small">{o.phone ?? "-"}<div className="muted">{o.address ?? ""}</div><div className="muted">{o.service_sigungu.length ? o.service_sigungu.join(", ") : "전 지역"}</div></td>
                  <td>
                    {o.status === "approved" ? <span className="pill ok" style={{ marginLeft: 0 }}>승인</span> : o.status === "pending" ? <span className="pill warn" style={{ marginLeft: 0 }}>대기</span> : <span className="pill bad" style={{ marginLeft: 0 }}>정지</span>}
                    {o.status === "approved" && <div className="small muted">{o.dispatch_enabled ? "수임 가능" : "수임 중지"}</div>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {o.status !== "approved" && <button className="btn small" disabled={!!busy} onClick={() => act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "approved", dispatchEnabled: true } }))}>승인</button>}{" "}
                    {o.status === "approved" && <button className="btn small ghost" disabled={!!busy} onClick={() => act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "approved", dispatchEnabled: !o.dispatch_enabled } }))}>{o.dispatch_enabled ? "수임 중지" : "수임 허용"}</button>}{" "}
                    {o.status === "approved" && !o.is_operator && <button className="btn small ghost" disabled={!!busy} onClick={() => { if (window.confirm(`${josa(o.name, "을/를")} 운영 사무소로 지정합니다. (운영 사무소는 한 곳)`)) act(o.id, () => api("/api/admin/operator", { body: { officeId: o.id } })); }}>운영 사무소로 지정</button>}{" "}
                    {o.status !== "suspended" && <button className="btn small danger" disabled={!!busy} onClick={() => { if (window.confirm(`${josa(o.name, "을/를")} 정지합니다.`)) act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "suspended", dispatchEnabled: false } })); }}>정지</button>}
                  </td>
                </tr>
              ))}
              {data.offices.length === 0 && <tr><td colSpan={5} className="muted">등록된 사무소가 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>운영 설정</h2>
        {data.settings.filter((s) => typeof s.value === "boolean").map((s) => (
          <div className="toggle" key={s.key}>
            <div><strong>{SETTING_LABEL[s.key] ?? s.key}</strong><div className="d">{s.description}</div></div>
            <label className="check" style={{ margin: 0 }}>
              <input type="checkbox" checked={s.value === true} disabled={!!busy} onChange={(e) => act(s.key, () => api("/api/admin/settings", { body: { key: s.key, value: e.target.checked } }))} />
              {s.value ? "켜짐" : "꺼짐"}
            </label>
          </div>
        ))}
        {data.settings.filter((s) => NUMBER_SETTING[s.key]).map((s) => <NumberSetting key={`${s.key}-${String(s.value)}`} s={s} busy={busy} act={act} />)}
        <div className="toggle">
          <div><strong>참여 사무소 이용약관</strong><div className="d">현재 버전 {termsVersion || "-"}. 문안이 확정되면 버전을 올리고, 모든 참여 사무소가 다시 동의해야 수임 신청을 할 수 있습니다.</div></div>
          <a className="btn small ghost" href="/partner/terms" target="_blank">약관 보기</a>
        </div>
      </section>
    </>
  );
}
