"use client";
import { josa } from "@/josa";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Application, Offer, OpenCall, PartnerOffice } from "@/server/partner";
import type { Me } from "@/server/me";
import { api, fmtDateTime, won } from "../_components/api";
import { StagePill } from "../_components/StageBar";
import OfficeSeal from "../_components/OfficeSeal";
import OfficeDocs from "../_components/OfficeDocs";
import { ARCHITECT_NEXT, JourneyStrip, NextSteps, StageFilter, stageFilterMatch, type StageFilterValue } from "../_components/Journey";

const TYPE: Record<string, string> = { multi_unit: "다세대", multi_household: "다가구", detached: "단독" };
const VERDICT: Record<string, string> = { eligible: "대상", ineligible: "비대상", needs_review: "확인 필요" };
const APP_STATUS: Record<Application["status"], [string, string]> = {
  pending: ["배정 대기", "warn"], accepted: ["배정됨", "ok"], declined: ["배정 안 됨", ""], withdrawn: ["취소·반환", ""],
};
type Settings = { case_auto_assign: boolean; partner_terms_version: string; office_auto_approve: boolean };
type MyCase = { id: string; case_no: string; stage: string; address: string; building_type: string | null; est_violation_area: number | null; office_id: string; created_at: string; updated_at: string; contracts: { citizen_signed_at: string | null } | null; fee_change_requests?: { status: string }[] };
type Overview = { me: Me; settings: Settings | null; offices: PartnerOffice[]; calls: OpenCall[]; applications: Application[]; offers?: Offer[]; cases: MyCase[] };
type Tab = "calls" | "apps" | "cases" | "office";

const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

/** 운영 사무소가 보낸 배정 요청: 수락하면 배정, 거절하면 사건은 열린 요청에 남음 */
function OfferCard({ f, call, onChanged }: { f: Offer; call: OpenCall | undefined; onChanged: (msg: string) => void }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function respond(accept: boolean) {
    if (accept && !window.confirm(`${josa(f.case_no, "을/를")} 맡습니다. 수락하면 바로 배정되고 정확한 주소와 소유자 연락처가 열립니다.`)) return;
    setBusy(true); setError("");
    try {
      await api(`/api/partner/offers/${f.id}`, { body: { accept, ...(reason.trim() ? { reason: reason.trim() } : {}) } });
      onChanged(accept ? `${josa(f.case_no, "을/를")} 수락했습니다. 「내 사건」에서 계약을 제안하세요.` : `${f.case_no} 배정 요청을 거절했습니다.`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="case offer">
      <div className="top"><span className="no">{f.case_no}</span><span className="pill warn">배정 요청 · {fmtDateTime(f.expires_at)}까지</span></div>
      <div className="addr">{f.address_public}</div>
      {call && (
        <p className="small muted" style={{ margin: "0 0 4px" }}>
          {[call.building_type && TYPE[call.building_type], call.violation_summary, call.est_violation_area != null && `위반 약 ${call.est_violation_area}㎡`,
            call.self_check_total != null && `자가진단 ${won(call.self_check_total)}`, call.self_check_verdict && VERDICT[call.self_check_verdict]].filter(Boolean).join(" · ")}
        </p>
      )}
      {f.note && <p className="small" style={{ margin: "0 0 6px", whiteSpace: "pre-wrap" }}>운영 사무소: {f.note}</p>}
      {error && <div className="note bad">{error}</div>}
      {declining ? (
        <div>
          <label className="f"><span>거절 사유 (선택, 운영 사무소에만 보임)</span>
            <input type="text" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 이번 달 일정이 찼습니다" />
          </label>
          <div className="actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn small" disabled={busy} onClick={() => respond(false)}>거절 보내기</button>
            <button className="btn small ghost" disabled={busy} onClick={() => setDeclining(false)}>돌아가기</button>
          </div>
        </div>
      ) : (
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button className="btn small" disabled={busy} onClick={() => respond(true)}>수락</button>
          <button className="btn small ghost" disabled={busy} onClick={() => setDeclining(true)}>거절</button>
        </div>
      )}
    </div>
  );
}

// ── 가입 전 ────────────────────────────────────────────────────────────────
function Join({ settings, onDone }: { settings: Settings; onDone: (msg: string) => void }) {
  const [mode, setMode] = useState<"register" | "code">("register");
  const [f, setF] = useState({ name: "", representativeName: "", architectLicenseNo: "", officeRegNo: "", address: "", phone: "", sigungu: "" });
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const ready = f.name.trim().length >= 2 && f.representativeName.trim() && f.architectLicenseNo.trim().length >= 3 && f.officeRegNo.trim().length >= 3 && agree;

  async function register(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await api<{ id: string; status: string }>("/api/offices", {
        body: {
          name: f.name.trim(), representativeName: f.representativeName.trim(),
          architectLicenseNo: f.architectLicenseNo.trim(), officeRegNo: f.officeRegNo.trim(),
          address: f.address.trim() || undefined, phone: f.phone.trim() || undefined,
          serviceSigungu: f.sigungu.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50),
        },
      });
      await api("/api/partner/terms", { body: { officeId: r.id, version: settings.partner_terms_version } });
      onDone(r.status === "approved" ? "등록되었습니다. 바로 열린 요청을 볼 수 있습니다." : "등록 신청을 받았습니다. 아래 '사무소 정보'에서 자격 서류를 올려 주세요.");
    } catch (err) {
      const m = (err as Error).message;
      setError(/duplicate|unique/i.test(m) ? "이미 등록된 사무소 신고번호입니다. 같은 사무소 동료라면 초대 코드로 합류하세요." : m);
    } finally { setBusy(false); }
  }

  async function join(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await api("/api/partner/join", { body: { code } }); onDone("사무소에 합류했습니다."); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <section className="card">
      <h2>참여 사무소 등록</h2>
      <p className="sub">
        양성화 상담 요청을 받아 수임하려면 건축사사무소를 등록하세요. 지금은 이용료가 없습니다.
        {settings.office_auto_approve ? "" : " 등록하면 운영 사무소가 자격과 개설신고를 확인한 뒤 승인합니다."}
      </p>
      <div className="actions" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
        <button className={`btn small ${mode === "register" ? "" : "ghost"}`} onClick={() => setMode("register")}>새 사무소 등록</button>
        <button className={`btn small ${mode === "code" ? "" : "ghost"}`} onClick={() => setMode("code")}>초대 코드로 합류</button>
      </div>
      {error && <div className="note bad">{error}</div>}
      {mode === "code" ? (
        <form onSubmit={join}>
          <label className="f"><span>초대 코드 (8자리)</span>
            <input type="text" value={code} maxLength={12} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="예: K7M2Q9PX" autoComplete="off" />
            <small>이미 등록된 사무소의 동료가 &lsquo;사무소 정보 → 동료 초대&rsquo;에서 만든 코드입니다. 7일 안에 한 번만 쓸 수 있습니다.</small>
          </label>
          <div className="actions" style={{ justifyContent: "flex-end" }}><button className="btn" disabled={busy || code.trim().length < 6}>{busy ? "확인 중…" : "합류하기"}</button></div>
        </form>
      ) : (
        <form onSubmit={register}>
          <div className="grid2">
            <label className="f"><span>사무소 이름</span><input type="text" value={f.name} maxLength={100} onChange={set("name")} /></label>
            <label className="f"><span>대표 건축사</span><input type="text" value={f.representativeName} maxLength={50} onChange={set("representativeName")} /></label>
            <label className="f"><span>건축사 자격번호</span><input type="text" value={f.architectLicenseNo} maxLength={30} onChange={set("architectLicenseNo")} /></label>
            <label className="f"><span>건축사사무소 신고번호</span><input type="text" value={f.officeRegNo} maxLength={50} onChange={set("officeRegNo")} /></label>
            <label className="f"><span>사무소 주소</span><input type="text" value={f.address} maxLength={200} onChange={set("address")} /></label>
            <label className="f"><span>대표 전화</span><input type="tel" value={f.phone} maxLength={30} onChange={set("phone")} placeholder="02-123-4567" /></label>
          </div>
          <label className="f"><span>수임 희망 지역 (시·군·구)</span>
            <input type="text" value={f.sigungu} onChange={set("sigungu")} placeholder="예: 강화군, 옹진군, 김포시" />
            <small>쉼표로 구분. 비워 두면 전체 지역. 배정할 때 참고합니다.</small>
          </label>
          <label className="check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span><Link href="/partner/terms" target="_blank">참여 사무소 이용약관</Link>을 읽었고 동의합니다. 배정된 사건은 우리 사무소 이름으로 의뢰인과 직접 계약합니다.</span>
          </label>
          <div className="actions" style={{ justifyContent: "flex-end" }}><button className="btn" disabled={busy || !ready}>{busy ? "등록 중…" : "등록 신청"}</button></div>
        </form>
      )}
    </section>
  );
}

// ── 열린 요청 한 건 ─────────────────────────────────────────────────────────
function CallCard({ c, office, autoAssign, onChanged }: { c: OpenCall; office: PartnerOffice; autoAssign: boolean; onChanged: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [fee, setFee] = useState("");
  const [visit, setVisit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const applied = c.my_application_status === "pending";

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const feeKrw = fee.trim() ? Math.round(Number(fee.replace(/,/g, "")) * 10000) : null;
      if (feeKrw != null && !Number.isFinite(feeKrw)) throw new Error("예상 용역비는 숫자(만 원)로 입력해 주세요.");
      const r = await api<{ assigned: boolean }>("/api/partner/apply", {
        body: { caseId: c.case_id, officeId: office.id, note: note.trim() || undefined, estFeeKrw: feeKrw, earliestVisit: visit || null },
      });
      setOpen(false);
      onChanged(r.assigned ? `${josa(c.case_no, "이/가")} 배정되었습니다. '내 사건'에서 연락처를 확인하세요.` : `${c.case_no} 수임 신청을 보냈습니다.`);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  async function withdraw() {
    if (!c.my_application_id || !window.confirm(`${c.case_no} 수임 신청을 취소합니다.`)) return;
    setBusy(true); setError("");
    try { await api(`/api/partner/applications/${c.my_application_id}/withdraw`, { body: {} }); onChanged(`${c.case_no} 신청을 취소했습니다.`); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="case">
      <div className="top">
        <span className="no">{c.case_no}</span>
        <span>{applied && <span className="pill warn">신청함</span>} <span className="small muted">{fmtDateTime(c.created_at)}</span></span>
      </div>
      <div className="addr">{c.address_public}</div>
      <dl className="facts">
        <dt>건물</dt><dd>{c.building_type ? TYPE[c.building_type] : "유형 미입력"}{c.est_violation_area ? ` · 위반 약 ${c.est_violation_area}㎡` : ""}
          {c.completed_by_cutoff === "yes" ? " · 2023년 이전 완공" : c.completed_by_cutoff === "no" ? " · 2024년 이후 완공(대상 아닐 수 있음)" : ""}</dd>
        {c.violation_summary && <><dt>위반 내용</dt><dd>{c.violation_summary}</dd></>}
        {(c.self_check_total != null || c.self_check_verdict) && (
          <><dt>자가진단</dt><dd>{c.self_check_verdict ? VERDICT[c.self_check_verdict] ?? c.self_check_verdict : ""}{c.self_check_total != null ? ` · 예상 부담금 ${won(Number(c.self_check_total))}` : ""}</dd></>
        )}
      </dl>
      {error && <div className="note bad">{error}</div>}
      {!open && (
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button className="btn small" disabled={busy} onClick={() => setOpen(true)}>{applied ? "신청 내용 고치기" : autoAssign ? "수임하기" : "수임 신청"}</button>
          {applied && <button className="btn small ghost" disabled={busy} onClick={withdraw}>신청 취소</button>}
        </div>
      )}
      {open && (
        <form className="applyform" onSubmit={submit}>
          <label className="f"><span>운영 사무소에 남길 말 (선택)</span>
            <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="예: 연남동 일대 다세대 옥상 증축 5건 처리 경험. 평일 오후 방문 가능." />
          </label>
          <div className="grid2">
            <label className="f"><span>예상 용역비 (만 원, 선택)</span>
              <input type="text" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d,]/g, ""))} placeholder="예: 150" />
              <small>의뢰인과의 실제 계약 금액은 현장조사 뒤 정합니다.</small>
            </label>
            <label className="f"><span>가장 빠른 현장 방문일 (선택)</span><input type="date" value={visit} min={kstToday()} onChange={(e) => setVisit(e.target.value)} /></label>
          </div>
          {autoAssign && <p className="small muted" style={{ marginTop: 0 }}>지금은 먼저 신청한 사무소에 바로 배정됩니다.</p>}
          <div className="actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn small" disabled={busy}>{busy ? "보내는 중…" : applied ? "고친 내용 보내기" : autoAssign ? "수임하기" : "신청 보내기"}</button>
            <button type="button" className="btn small ghost" onClick={() => setOpen(false)}>닫기</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ── 사무소 정보 ─────────────────────────────────────────────────────────────
function OfficePanel({ o, me, termsVersion, onChanged }: { o: PartnerOffice; me: Me; termsVersion: string; onChanged: (msg: string) => void }) {
  const [f, setF] = useState({ phone: o.phone ?? "", address: o.address ?? "", sigungu: o.service_sigungu.join(", "), intro: o.intro ?? "" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError("");
    try { await fn(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      {error && <div className="note bad">{error}</div>}
      <h3 style={{ marginTop: 0 }}>등록 정보</h3>
      <dl className="facts">
        <dt>사무소</dt><dd><strong>{o.name}</strong>{o.is_operator && <span className="pill ok">운영 사무소</span>}</dd>
        <dt>대표 건축사</dt><dd>{o.representative_name}</dd>
        <dt>자격번호</dt><dd>{o.architect_license_no}</dd>
        <dt>신고번호</dt><dd>{o.office_reg_no}</dd>
        <dt>상태</dt><dd>{o.status === "approved" ? (o.dispatch_enabled ? "승인 · 수임 가능" : "승인 · 수임 중지") : o.status === "pending" ? "승인 대기" : "정지"}</dd>
        {!o.is_operator && <><dt>이용약관</dt><dd>{o.partner_terms_version === termsVersion && o.partner_terms_accepted_at ? `동의함 (${fmtDateTime(o.partner_terms_accepted_at)})` : "동의 필요"} · <Link href="/partner/terms">약관 보기</Link></dd></>}
      </dl>
      <p className="small muted">사무소 이름·대표·자격번호·신고번호를 바꾸려면 운영 사무소에 알려 주세요.</p>

      <h3>연락처와 수임 지역</h3>
      <form onSubmit={(e) => { e.preventDefault(); run(async () => {
        await api(`/api/partner/offices/${o.id}`, { body: {
          phone: f.phone.trim() || null, address: f.address.trim() || null, intro: f.intro.trim() || null,
          serviceSigungu: f.sigungu.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50),
        } });
        onChanged("사무소 정보를 저장했습니다.");
      }); }}>
        <div className="grid2">
          <label className="f"><span>대표 전화</span><input type="tel" value={f.phone} maxLength={30} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="f"><span>사무소 주소</span><input type="text" value={f.address} maxLength={200} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
        </div>
        <label className="f"><span>수임 희망 지역 (시·군·구)</span><input type="text" value={f.sigungu} onChange={(e) => setF({ ...f, sigungu: e.target.value })} placeholder="비워 두면 전체 지역" /></label>
        <label className="f"><span>사무소 소개 (운영 사무소가 배정할 때 참고)</span>
          <textarea value={f.intro} maxLength={1000} onChange={(e) => setF({ ...f, intro: e.target.value })} placeholder="예: 강화·김포 다세대 양성화 경험 다수. 토요일 방문 가능." />
        </label>
        <div className="actions" style={{ justifyContent: "flex-end" }}><button className="btn small" disabled={busy}>저장</button></div>
      </form>

      <h3>자격 서류</h3>
      <p className="small muted" style={{ marginTop: 0 }}>건축사 자격등록증과 건축사사무소 개설신고확인증 사본을 올려 주세요. 운영 사무소가 확인한 뒤 승인합니다.</p>
      <OfficeDocs officeId={o.id} />

      <h3>날인용 도장·서명</h3>
      <p className="small muted" style={{ marginTop: 0 }}>현장조사서·신고서 작성 자료·심의도서 목록·체크리스트를 인쇄할 때 서명란에 찍힙니다.</p>
      <OfficeSeal officeId={o.id} />

      <h3>소속 건축사 ({o.office_members.length})</h3>
      <ul style={{ margin: "0 0 10px", paddingLeft: 18 }}>
        {o.office_members.map((m) => <li key={m.user_id}>{m.profiles?.full_name || "이름 미입력"}{m.user_id === me.user?.id ? " (나)" : ""}</li>)}
      </ul>
      <p className="small muted" style={{ marginTop: 0 }}>소속 건축사는 모두 같은 권한으로 사건을 보고 처리합니다.</p>
      {code ? (
        <div className="note info">
          <div>동료에게 이 코드를 알려 주세요. 7일 안에 한 번만 쓸 수 있습니다.</div>
          <div style={{ margin: "8px 0" }}><span className="code">{code}</span></div>
          <div className="small">동료가 로그인한 뒤 이 화면(건축사 메뉴)에서 &lsquo;초대 코드로 합류&rsquo;에 입력하면 됩니다. 이 코드는 다시 볼 수 없습니다.</div>
        </div>
      ) : (
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button className="btn small ghost" disabled={busy} onClick={() => run(async () => setCode((await api<{ code: string }>(`/api/partner/offices/${o.id}/invite`, { body: {} })).code))}>동료 초대 코드 만들기</button>
          {o.office_members.length > 1 && (
            <button className="btn small danger" disabled={busy} onClick={() => {
              if (!window.confirm(`${o.name}에서 나갑니다. 이 사무소의 사건을 더 이상 볼 수 없습니다.`)) return;
              run(async () => { await api(`/api/partner/offices/${o.id}/leave`, { body: {} }); onChanged("사무소에서 나왔습니다."); });
            }}>이 사무소에서 나가기</button>
          )}
        </div>
      )}
    </>
  );
}

export default function PartnerHome() {
  const [d, setD] = useState<Overview | null>(null);
  const [officeId, setOfficeId] = useState("");
  const [tab, setTab] = useState<Tab>("calls");
  const [caseFilter, setCaseFilter] = useState<StageFilterValue>("open");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api<Overview>("/api/partner/overview").then((x) => { setD(x); setError(""); }).catch((e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);
  const changed = (m: string) => { setMsg(m); load(); };

  const office = useMemo(() => d?.offices.find((o) => o.id === officeId) ?? d?.offices.find((o) => o.status === "approved") ?? d?.offices[0], [d, officeId]);

  if (error && !d) return (
    <NextSteps tone="bad" title="건축사 화면을 불러오지 못했습니다" text={<p>{error}</p>}
      actions={[{ label: "다시 불러오기", onClick: () => { setError(""); load(); }, primary: true }, { label: "다시 로그인", href: "/login?next=/partner" }, { label: "처음 화면", href: "/" }]} />
  );
  if (!d) return <p className="muted">불러오는 중…</p>;
  if (!d.me.user) {
    return (
      <NextSteps icon="assign" title="건축사사무소 전용 화면입니다"
        text={<>
          <p>양성화 상담 요청을 받아 수임하려는 건축사사무소가 쓰는 화면입니다. 로그인한 뒤 사무소를 등록하거나, 이미 등록된 사무소의 초대 코드로 합류하세요. 지금은 이용료가 없습니다.</p>
          <p>상담을 신청하려는 건물 소유자라면 자가진단에서 신청하시면 됩니다.</p>
        </>}
        actions={[
          { label: "로그인", href: "/login?next=/partner", primary: true },
          { label: "참여 사무소 이용약관", href: "/partner/terms" },
          { label: "화면 미리 보기 (데모)", href: "/demo" },
          { label: "소유자: 자가진단", href: "/check" },
        ]} />
    );
  }
  if (!d.settings) return <p className="muted">불러오는 중…</p>;
  if (!office) return <>{msg && <div className="note info">{msg}</div>}<Join settings={d.settings} onDone={changed} /></>;

  const termsOk = office.is_operator || office.partner_terms_version === d.settings.partner_terms_version;
  const canApply = office.status === "approved" && office.dispatch_enabled;
  const apps = d.applications.filter((a) => a.office_id === office.id);
  const pendingApps = apps.filter((a) => a.status === "pending").length;
  const cases = d.cases.filter((c) => c.office_id === office.id);
  const activeCases = cases.filter((c) => !["approved", "rejected", "withdrawn"].includes(c.stage));
  const effectiveTab: Tab = office.status === "approved" ? tab : "office";
  const offers = (d.offers ?? []).filter((f) => f.office_id === office.id && f.status === "pending" && new Date(f.expires_at).getTime() > Date.now());

  return (
    <>
      {msg && <div className="note info">{msg}</div>}
      {error && <div className="note bad">{error}</div>}

      {d.offices.length > 1 && (
        <label className="f" style={{ maxWidth: 360 }}><span>사무소</span>
          <select value={office.id} onChange={(e) => setOfficeId(e.target.value)}>
            {d.offices.map((o) => <option key={o.id} value={o.id}>{o.name}{o.is_operator ? " (운영)" : ""}</option>)}
          </select>
        </label>
      )}

      {office.status === "pending" && (
        <div className="note warn">
          <strong>{office.name}</strong>{josa(office.name, "은/는").slice(office.name.length)} 승인 대기 중입니다. 아래에 자격 서류를 올리면 운영 사무소가 확인한 뒤 승인합니다. 승인되면 열린 요청이 보입니다.
        </div>
      )}
      {office.status === "suspended" && <div className="note bad"><strong>{office.name}</strong>{josa(office.name, "은/는").slice(office.name.length)} 참여가 정지되었습니다. 운영 사무소에 문의해 주세요.</div>}
      {office.status === "approved" && !office.dispatch_enabled && <div className="note warn">지금은 수임 신청이 막혀 있습니다. 이미 배정된 사건은 그대로 처리할 수 있습니다.</div>}
      {office.status === "approved" && !termsOk && (
        <div className="note warn">
          참여 사무소 이용약관(버전 {d.settings.partner_terms_version})에 동의해야 수임 신청을 할 수 있습니다.{" "}
          <Link href="/partner/terms">약관 읽기</Link>
          <div className="actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
            <button className="btn small" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await api("/api/partner/terms", { body: { officeId: office.id, version: d.settings!.partner_terms_version } }); changed("이용약관에 동의했습니다."); }
              catch (e) { setError((e as Error).message); } finally { setBusy(false); }
            }}>약관을 읽었고 동의합니다</button>
          </div>
        </div>
      )}

      {office.status === "approved" && offers.length > 0 && (
        <section className="card">
          <h2>배정 요청 ({offers.length})</h2>
          <p className="sub">운영 사무소가 이 사건을 맡아 줄 수 있는지 묻습니다. 기한 안에 수락하면 배정되고, 거절하거나 기한이 지나면 다른 사무소에 넘어갑니다.</p>
          {offers.map((f) => <OfferCard key={f.id} f={f} call={d.calls.find((c) => c.case_id === f.case_id)} onChanged={changed} />)}
        </section>
      )}

      <div className="tabs" role="tablist" aria-label="참여 사무소 메뉴">
        {office.status === "approved" && <>
          <button role="tab" aria-selected={effectiveTab === "calls"} onClick={() => setTab("calls")}>열린 요청<span className="n">{canApply ? d.calls.length : 0}</span></button>
          <button role="tab" aria-selected={effectiveTab === "apps"} onClick={() => setTab("apps")}>내 신청<span className="n">{pendingApps}</span></button>
          <button role="tab" aria-selected={effectiveTab === "cases"} onClick={() => setTab("cases")}>내 사건<span className="n">{activeCases.length}</span></button>
        </>}
        <button role="tab" aria-selected={effectiveTab === "office"} onClick={() => setTab("office")}>사무소 정보</button>
      </div>

      <section className="card tabpanel" role="tabpanel">
        {effectiveTab === "calls" && (
          <>
            <p className="sub">
              {d.settings.case_auto_assign
                ? "먼저 신청한 사무소에 바로 배정됩니다."
                : "운영 사무소가 신청을 보고 배정합니다."}{" "}
              배정되면 &lsquo;내 사건&rsquo;에 나타나고 정확한 주소와 소유자 연락처가 열립니다. 계약은 우리 사무소 이름으로 의뢰인과 직접 맺습니다.
            </p>
            {!canApply ? (
                <NextSteps icon="check" title={office.status === "approved" ? "수임이 아직 허용되지 않았습니다" : "등록 심사 중입니다"}
                  text={<p>{office.status === "approved" ? "운영자가 수임을 허용하면 여기에 요청이 보입니다." : "건축사 자격등록증과 개설신고확인증을 「사무소 정보」에 올리면 운영자가 확인한 뒤 승인합니다."}</p>}
                  actions={[{ label: "사무소 정보·서류 올리기", onClick: () => setTab("office"), primary: true }]} />
              ) : d.calls.length === 0 ? (
                <NextSteps icon="apply" title="지금은 열린 요청이 없습니다"
                  text={<p>새 상담 요청이 들어오면 여기에 보입니다. 수임 지역을 넓히면 더 많은 요청을 받을 수 있습니다. 이미 배정된 사건은 「내 사건」에 있습니다.</p>}
                  actions={[{ label: "수임 지역 바꾸기", onClick: () => setTab("office"), primary: true }, ...(cases.length ? [{ label: `내 사건 ${cases.length}건`, onClick: () => setTab("cases") }] : [])]} />
              ) : !termsOk ? (
                <NextSteps icon="contract" title={`열린 요청 ${d.calls.length}건이 기다리고 있습니다`} text={<p>위의 참여 사무소 이용약관에 동의하면 요청을 보고 수임 신청을 할 수 있습니다.</p>}
                  actions={[{ label: "이용약관 읽기", href: "/partner/terms", primary: true }]} />
              )
              : d.calls.map((c) => <CallCard key={c.case_id} c={c} office={office} autoAssign={d.settings!.case_auto_assign} onChanged={changed} />)}
          </>
        )}

        {effectiveTab === "apps" && (
          apps.length === 0 ? (
            <NextSteps icon="apply" title="아직 수임 신청이 없습니다" text={<p>「열린 요청」에서 맡고 싶은 사건에 수임 신청을 하면 여기서 결과를 볼 수 있습니다.</p>}
              actions={[{ label: "열린 요청 보기", onClick: () => setTab("calls"), primary: true }]} />
          ) : apps.map((a) => {
            const [label, cls] = APP_STATUS[a.status];
            const linked = a.status === "accepted" && cases.some((c) => c.id === a.case_id);
            return (
              <div className="case" key={a.id}>
                <div className="top">
                  {linked ? <Link className="no" href={`/partner/cases/${a.case_id}`}>{a.case_no}</Link> : <span className="no">{a.case_no}</span>}
                  <span className={`pill ${cls}`}>{label}</span>
                </div>
                <div className="addr">{a.address_public}</div>
                {a.note && <p className="small" style={{ margin: "0 0 4px", whiteSpace: "pre-wrap" }}>{a.note}</p>}
                <p className="small muted" style={{ margin: 0 }}>
                  {[`신청 ${fmtDateTime(a.created_at)}`, a.est_fee_krw != null && `예상 용역비 ${won(a.est_fee_krw)}`, a.earliest_visit && `방문 ${a.earliest_visit}부터`].filter(Boolean).join(" · ")}
                </p>
              </div>
            );
          })
        )}

        {effectiveTab === "cases" && (
          cases.length === 0 ? (
            <NextSteps icon="assign" title="배정된 사건이 없습니다" text={<p>열린 요청에 수임 신청을 하고 배정되면 사건이 여기에 생기고, 정확한 주소와 소유자 연락처가 열립니다.</p>}
              actions={[{ label: "열린 요청 보기", onClick: () => setTab("calls"), primary: true }]} />
          ) : (<>
            <StageFilter stages={cases.map((c) => c.stage)} value={caseFilter} onChange={setCaseFilter} hide={["submitted"]} />
            {cases.filter((c) => stageFilterMatch(c.stage, caseFilter)).length === 0 && <p className="sub">이 단계의 사건이 없습니다.</p>}
            {cases.filter((c) => stageFilterMatch(c.stage, caseFilter)).map((c) => (
            <div className="case" key={c.id}>
              <div className="top"><Link className="no" href={`/partner/cases/${c.id}`}>{c.case_no}</Link><StagePill stage={c.stage} /></div>
              <div className="addr">{c.address}</div>
              <JourneyStrip stage={c.stage} />
              {ARCHITECT_NEXT[c.stage] && <p className="case-next"><strong>할 일</strong> {ARCHITECT_NEXT[c.stage]}</p>}
              <p className="small muted" style={{ margin: "0 0 8px" }}>
                {c.building_type ? TYPE[c.building_type] : "유형 미입력"}{c.est_violation_area ? ` · 위반 약 ${c.est_violation_area}㎡` : ""} · 최근 변경 {fmtDateTime(c.updated_at)}
                {c.stage === "claimed" && !c.contracts?.citizen_signed_at ? " · 계약 전" : ""}
              </p>
              {c.fee_change_requests?.some((r) => r.status === "open") && <p className="case-next"><strong>보수 조정 요청</strong> 소유자가 계약 금액 조정을 요청했습니다. 열어서 답해 주세요.</p>}
              <Link className="btn small" href={`/partner/cases/${c.id}`}>열기 (연락처·계약·현장조사)</Link>
            </div>
            ))}
          </>)
        )}

        {effectiveTab === "office" && <OfficePanel key={office.id} o={office} me={d.me} termsVersion={d.settings.partner_terms_version} onChanged={changed} />}
      </section>
    </>
  );
}
