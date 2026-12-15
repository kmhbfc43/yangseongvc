"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Me } from "@/server/me";
import { api, fmtDateTime, won } from "../_components/api";
import { StagePill } from "../_components/StageBar";

const TYPE: Record<string, string> = { multi_unit: "다세대", multi_household: "다가구", detached: "단독" };
type Call = { case_id: string; case_no: string; address_public: string; sigungu: string | null; building_type: string | null; violation_summary: string | null; est_violation_area: number | null; completed_by_cutoff: string | null; created_at: string };
type MyCase = { id: string; case_no: string; stage: string; address: string; building_type: string | null; est_violation_area: number | null; office_id: string | null; created_at: string };
type Detail = {
  case: { intake: { note?: string | null; selfCheck?: { result?: { eligibility?: { verdict: string } | null; estimate?: { total: number } | null } } } };
  contact: { owner_name: string; owner_phone: string } | null;
};

function RegisterForm({ autoApprove, onDone }: { autoApprove: boolean; onDone: () => void }) {
  const [f, setF] = useState({ name: "", representativeName: "", architectLicenseNo: "", officeRegNo: "", address: "", phone: "", sigungu: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const ready = f.name.trim().length >= 2 && f.representativeName.trim() && f.architectLicenseNo.trim().length >= 3 && f.officeRegNo.trim().length >= 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await api("/api/offices", {
        body: {
          name: f.name.trim(), representativeName: f.representativeName.trim(),
          architectLicenseNo: f.architectLicenseNo.trim(), officeRegNo: f.officeRegNo.trim(),
          address: f.address.trim() || undefined, phone: f.phone.trim() || undefined,
          serviceSigungu: f.sigungu.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50),
        },
      });
      onDone();
    } catch (err) {
      const m = (err as Error).message;
      setError(/duplicate|unique/i.test(m) ? "이미 등록된 사무소 신고번호입니다." : m);
    } finally { setBusy(false); }
  }

  return (
    <section className="card">
      <h2>건축사사무소 등록</h2>
      <p className="sub">
        {autoApprove ? "등록하면 바로 상담 신청 목록을 보고 수임할 수 있습니다." : "등록 후 관리자가 자격과 사무소 신고를 확인하면 상담 신청 목록이 열립니다."}
      </p>
      {error && <div className="note bad">{error}</div>}
      <form onSubmit={submit}>
        <div className="grid2">
          <label className="f"><span>사무소 이름</span><input type="text" value={f.name} maxLength={100} onChange={set("name")} /></label>
          <label className="f"><span>대표 건축사</span><input type="text" value={f.representativeName} maxLength={50} onChange={set("representativeName")} /></label>
          <label className="f"><span>건축사 자격번호</span><input type="text" value={f.architectLicenseNo} maxLength={30} onChange={set("architectLicenseNo")} /></label>
          <label className="f"><span>건축사사무소 신고번호</span><input type="text" value={f.officeRegNo} maxLength={50} onChange={set("officeRegNo")} /></label>
          <label className="f"><span>사무소 주소</span><input type="text" value={f.address} maxLength={200} onChange={set("address")} /></label>
          <label className="f"><span>대표 전화</span><input type="tel" value={f.phone} maxLength={30} onChange={set("phone")} placeholder="02-123-4567" /></label>
        </div>
        <label className="f"><span>수임 희망 지역 (시·군·구)</span>
          <input type="text" value={f.sigungu} onChange={set("sigungu")} placeholder="예: 마포구, 서대문구, 은평구" />
          <small>쉼표로 구분. 비워 두면 전체 지역</small>
        </label>
        <div className="actions" style={{ justifyContent: "flex-end" }}>
          <button className="btn" disabled={busy || !ready}>{busy ? "등록 중…" : "등록 신청"}</button>
        </div>
      </form>
    </section>
  );
}

function OfficeCase({ c }: { c: MyCase }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const sc = d?.case.intake.selfCheck?.result;
  return (
    <div className="case">
      <div className="top"><span className="no">{c.case_no}</span><StagePill stage={c.stage} /></div>
      <div className="addr">{c.address}</div>
      <p className="small muted" style={{ margin: 0 }}>
        {c.building_type ? TYPE[c.building_type] : "유형 미입력"}{c.est_violation_area != null ? ` · 위반 약 ${c.est_violation_area}㎡` : ""} · 접수 {fmtDateTime(c.created_at)}
      </p>
      {d && (
        <div className="note info">
          {d.contact ? <div><strong>{d.contact.owner_name}</strong> · <a href={`tel:${d.contact.owner_phone}`}>{d.contact.owner_phone}</a></div> : <div>연락처 없음</div>}
          {d.case.intake.note && <div style={{ whiteSpace: "pre-wrap" }}>메모: {d.case.intake.note}</div>}
          {sc?.estimate && <div>자가진단 예상 부담금 {won(sc.estimate.total)}{sc.eligibility ? ` · 판단 ${sc.eligibility.verdict === "eligible" ? "대상" : sc.eligibility.verdict === "ineligible" ? "비대상" : "확인 필요"}` : ""}</div>}
        </div>
      )}
      {error && <div className="note bad">{error}</div>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        {!d && <button className="btn small ghost" onClick={() => api<Detail>(`/api/cases/${c.id}`).then(setD).catch((e) => setError((e as Error).message))}>연락처·자가진단 보기</button>}
        {c.stage === "claimed" && (
          <button className="btn small danger" disabled={busy} onClick={async () => {
            if (!window.confirm("이 사건을 반환하면 다른 사무소가 수임할 수 있게 됩니다. 계속할까요?")) return;
            setBusy(true);
            try { await api(`/api/cases/${c.id}/release`, { body: {} }); setGone(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
          }}>수임 반환</button>
        )}
      </div>
    </div>
  );
}

export default function OfficeHome() {
  const [me, setMe] = useState<Me | null>(null);
  const [autoApprove, setAutoApprove] = useState(false);
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [cases, setCases] = useState<MyCase[] | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    try {
      const [m, s] = await Promise.all([api<Me>("/api/me"), api<{ office_auto_approve: boolean }>("/api/settings")]);
      setMe(m); setAutoApprove(s.office_auto_approve);
      if (m.offices.some((o) => o.status === "approved" && o.dispatchEnabled)) {
        const [c, mine] = await Promise.all([api<Call[]>("/api/calls"), api<MyCase[]>("/api/cases")]);
        setCalls(c); setCases(mine.filter((x) => x.office_id));
      } else if (m.offices.some((o) => o.status === "approved")) {
        setCases((await api<MyCase[]>("/api/cases")).filter((x) => x.office_id));
      }
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { load(); }, []);

  if (error) return <div className="note bad">{error}</div>;
  if (!me) return <p className="muted">불러오는 중…</p>;
  if (!me.user) {
    return (
      <section className="card">
        <h2>건축사사무소 전용</h2>
        <p className="sub">상담 신청을 받아 수임하려면 로그인한 뒤 사무소를 등록하세요.</p>
        <Link className="btn" href="/login?next=/office">로그인</Link>
      </section>
    );
  }
  const dispatchOffice = me.offices.find((o) => o.status === "approved" && o.dispatchEnabled);

  return (
    <>
      {msg && <div className="note info">{msg}</div>}
      {me.offices.length === 0 ? (
        <RegisterForm autoApprove={autoApprove} onDone={() => { setMsg("등록 신청을 받았습니다."); load(); }} />
      ) : (
        <section className="card">
          <h2>내 사무소</h2>
          {me.offices.map((o) => (
            <div key={o.id} className="toggle">
              <div><strong>{o.name}</strong> <span className="small muted">({o.memberRole === "owner" ? "대표" : "소속"})</span></div>
              <div>
                {o.status === "approved" ? <span className="pill ok">승인</span> : o.status === "pending" ? <span className="pill warn">승인 대기</span> : <span className="pill bad">정지</span>}
                {o.status === "approved" && !o.dispatchEnabled && <span className="pill warn">수임 중지</span>}
              </div>
            </div>
          ))}
          {me.offices.every((o) => o.status === "pending") && <p className="sub" style={{ marginTop: 10, marginBottom: 0 }}>관리자 확인 후 상담 신청 목록이 열립니다. 확인이 끝나면 이 화면을 새로고침하세요.</p>}
        </section>
      )}

      {dispatchOffice && calls && (
        <section className="card">
          <h2>상담 신청 대기 ({calls.length})</h2>
          <p className="sub">수임하면 소유자 연락처와 정확한 주소가 열립니다. 계약 전 수임은 사무소당 10건까지입니다.</p>
          {calls.length === 0 && <p className="muted" style={{ margin: 0 }}>대기 중인 신청이 없습니다.</p>}
          {calls.map((c) => (
            <div className="case" key={c.case_id}>
              <div className="top"><span className="no">{c.case_no}</span><span className="small muted">{fmtDateTime(c.created_at)}</span></div>
              <div className="addr">{c.address_public}</div>
              <p className="small" style={{ margin: "0 0 8px" }}>
                {c.building_type ? TYPE[c.building_type] : "유형 미입력"}
                {c.est_violation_area != null ? ` · 위반 약 ${c.est_violation_area}㎡` : ""}
                {c.completed_by_cutoff === "yes" ? " · 2023년 이전 완공" : c.completed_by_cutoff === "no" ? " · 2024년 이후 완공(대상 아닐 수 있음)" : ""}
                {c.violation_summary ? <><br /><span className="muted">{c.violation_summary}</span></> : null}
              </p>
              <button className="btn small" onClick={async () => {
                try { await api(`/api/cases/${c.case_id}/claim`, { body: { officeId: dispatchOffice.id } }); setMsg(`${c.case_no}을(를) 수임했습니다. 아래 '수임한 사건'에서 연락처를 확인하세요.`); load(); }
                catch (e) { setMsg(""); setError((e as Error).message); }
              }}>수임하기</button>
            </div>
          ))}
        </section>
      )}

      {cases && (
        <section className="card">
          <h2>수임한 사건 ({cases.length})</h2>
          {cases.length === 0 && <p className="muted" style={{ margin: 0 }}>아직 수임한 사건이 없습니다.</p>}
          {cases.map((c) => <OfficeCase key={c.id} c={c} />)}
          <p className="small muted" style={{ marginBottom: 0 }}>용역계약·현장조사·단계 변경 화면은 다음 업데이트에서 열립니다. 그 전까지 진행 단계 변경은 관리자에게 요청해 주세요.</p>
        </section>
      )}
    </>
  );
}
