"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { nextStages, STAGE_LABEL, STAGES, type Stage } from "@/domain/workflow";
import { api, fmtDateTime, won } from "../_components/api";
import { StagePill } from "../_components/StageBar";

type Setting = { key: string; value: boolean; description: string; updated_at: string };
type Office = {
  id: string; name: string; representative_name: string; architect_license_no: string; office_reg_no: string;
  address: string | null; phone: string | null; service_sigungu: string[]; status: "pending" | "approved" | "suspended";
  dispatch_enabled: boolean; created_at: string;
};
type Case = {
  id: string; case_no: string; stage: Stage; address: string; sigungu: string | null; building_type: string | null;
  violation_summary: string | null; est_violation_area: number | null; completed_by_cutoff: string | null;
  intake: { note?: string | null; selfCheck?: { result?: { eligibility?: { verdict: string } | null; estimate?: { total: number } | null } } };
  locked: boolean; submitted_anonymously: boolean; created_at: string; office_id: string | null;
  offices: { name: string } | null; case_contacts: { owner_name: string; owner_phone: string } | null;
};
type Data = { settings: Setting[]; offices: Office[]; cases: Case[] };

const SETTING_LABEL: Record<string, string> = {
  office_auto_approve: "건축사사무소 자동 승인",
  office_auto_dispatch: "자동 승인 시 바로 수임 허용",
  link_anonymous_cases_on_login: "비로그인 접수 사건을 로그인 계정으로 옮기기 허용",
};
const TYPE: Record<string, string> = { multi_unit: "다세대", multi_household: "다가구", detached: "단독" };
const VERDICT: Record<string, string> = { eligible: "대상", ineligible: "비대상", needs_review: "확인 필요" };
// claimed / contracted happen only through claim and contract signing
// claimed → submitted goes through the office's release, not a stage change
const ADMIN_TARGETS = (s: Stage) => nextStages(s, "admin").filter((t) => t !== "claimed" && t !== "contracted" && !(s === "claimed" && t === "submitted"));

export default function AdminHome() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState<"login" | "admin" | null>(null);
  const [filter, setFilter] = useState<Stage | "open" | "all">("open");
  const [busy, setBusy] = useState("");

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
    if (filter === "all") return data.cases;
    if (filter === "open") return data.cases.filter((c) => !["approved", "rejected", "withdrawn"].includes(c.stage));
    return data.cases.filter((c) => c.stage === filter);
  }, [data, filter]);

  if (denied === "login") return <section className="card"><h2>관리자 로그인</h2><Link className="btn" href="/login?next=/admin">로그인</Link></section>;
  if (denied === "admin") return <div className="note bad">관리자 계정이 아닙니다.</div>;
  if (!data) return error ? <div className="note bad">{error}</div> : <p className="muted">불러오는 중…</p>;
  const pending = data.offices.filter((o) => o.status === "pending").length;
  const waiting = data.cases.filter((c) => c.stage === "submitted").length;

  return (
    <>
      {error && <div className="note bad">{error}</div>}
      <p className="sub">배정 대기 상담 <strong>{waiting}</strong>건 · 승인 대기 사무소 <strong>{pending}</strong>곳</p>

      <section className="card">
        <h2>사건 ({cases.length})</h2>
        <div className="actions" style={{ justifyContent: "flex-start", marginBottom: 10 }}>
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} style={{ maxWidth: 220 }}>
            <option value="open">진행 중 전체</option>
            <option value="all">전체 (종료 포함)</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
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
                    <td style={{ whiteSpace: "nowrap" }}><Link href={`/office/cases/${c.id}`}><strong>{c.case_no}</strong></Link><div className="small muted">{fmtDateTime(c.created_at)}</div>{c.submitted_anonymously && <span className="pill" style={{ marginLeft: 0 }}>비로그인</span>}</td>
                    <td><StagePill stage={c.stage} />{c.locked && <span className="pill bad">잠금</span>}</td>
                    <td style={{ minWidth: 220 }}>
                      {c.address}
                      <div className="small muted">{[c.building_type && TYPE[c.building_type], c.est_violation_area != null && `위반 ${c.est_violation_area}㎡`, c.completed_by_cutoff === "no" && "2024년 이후 완공"].filter(Boolean).join(" · ")}</div>
                      {c.violation_summary && <div className="small muted">{c.violation_summary}</div>}
                      {c.intake.note && <div className="small" style={{ whiteSpace: "pre-wrap" }}>메모: {c.intake.note}</div>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{c.case_contacts ? <>{c.case_contacts.owner_name}<div><a href={`tel:${c.case_contacts.owner_phone}`}>{c.case_contacts.owner_phone}</a></div></> : "-"}</td>
                    <td className="num">{sc?.estimate ? won(sc.estimate.total) : "-"}{sc?.eligibility && <div className="small muted">{VERDICT[sc.eligibility.verdict]}</div>}</td>
                    <td>{c.offices?.name ?? <span className="muted">미배정</span>}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {targets.length > 0 && (
                        <select value="" disabled={!!busy} style={{ maxWidth: 140, padding: "5px 6px", fontSize: 13 }} onChange={(e) => {
                          const to = e.target.value as Stage;
                          if (!to) return;
                          let filedAt: string | undefined;
                          if (to === "filed") {
                            const v = window.prompt("구청 신고 접수일 (YYYY-MM-DD)", new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()));
                            if (!v) return; filedAt = v.trim();
                          } else if (!window.confirm(`${c.case_no}: ${STAGE_LABEL[c.stage]} → ${STAGE_LABEL[to]}(으)로 바꿉니다.`)) return;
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
                  <td><strong>{o.name}</strong><div className="small muted">대표 {o.representative_name} · {fmtDateTime(o.created_at)}</div></td>
                  <td className="small">자격 {o.architect_license_no}<div>신고 {o.office_reg_no}</div></td>
                  <td className="small">{o.phone ?? "-"}<div className="muted">{o.address ?? ""}</div><div className="muted">{o.service_sigungu.length ? o.service_sigungu.join(", ") : "전 지역"}</div></td>
                  <td>
                    {o.status === "approved" ? <span className="pill ok" style={{ marginLeft: 0 }}>승인</span> : o.status === "pending" ? <span className="pill warn" style={{ marginLeft: 0 }}>대기</span> : <span className="pill bad" style={{ marginLeft: 0 }}>정지</span>}
                    {o.status === "approved" && <div className="small muted">{o.dispatch_enabled ? "수임 가능" : "수임 중지"}</div>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {o.status !== "approved" && <button className="btn small" disabled={!!busy} onClick={() => act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "approved", dispatchEnabled: true } }))}>승인</button>}{" "}
                    {o.status === "approved" && <button className="btn small ghost" disabled={!!busy} onClick={() => act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "approved", dispatchEnabled: !o.dispatch_enabled } }))}>{o.dispatch_enabled ? "수임 중지" : "수임 허용"}</button>}{" "}
                    {o.status !== "suspended" && <button className="btn small danger" disabled={!!busy} onClick={() => { if (window.confirm(`${o.name}을(를) 정지합니다.`)) act(o.id, () => api(`/api/admin/offices/${o.id}`, { body: { status: "suspended", dispatchEnabled: false } })); }}>정지</button>}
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
        {data.settings.map((s) => (
          <div className="toggle" key={s.key}>
            <div><strong>{SETTING_LABEL[s.key] ?? s.key}</strong><div className="d">{s.description}</div></div>
            <label className="check" style={{ margin: 0 }}>
              <input type="checkbox" checked={s.value === true} disabled={!!busy} onChange={(e) => act(s.key, () => api("/api/admin/settings", { body: { key: s.key, value: e.target.checked } }))} />
              {s.value ? "켜짐" : "꺼짐"}
            </label>
          </div>
        ))}
      </section>
    </>
  );
}
