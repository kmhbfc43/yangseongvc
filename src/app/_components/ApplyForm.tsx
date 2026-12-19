"use client";
import { siteAddress } from "@/domain/address";
import Link from "next/link";
import { ASSIGNMENT_NOTICE, PRIVACY_CONSENT, THIRD_PARTY_CONSENT } from "@/consent";
import { useState } from "react";
import { normalizePhone } from "@/phone";
import { JourneyMap, JourneyStrip } from "./Journey";
import { api } from "./api";

export interface ApplyPrefill {
  parcel: Record<string, string | null> | null;
  address: string;
  buildingType: string;
  violationSummary: string;
  estViolationArea: number;
  completedByCutoff: "yes" | "no" | "unknown";
  /** raw inputs the citizen used for the self-check (server recomputes) */
  selfCheck: { eligibility?: unknown; estimate?: unknown; form?: unknown } | null;
}

/** 자가진단 결과 아래의 "건축사 상담 신청". 로그인 없이 접수 — 조회 토큰은 서버가 httpOnly 쿠키에 보관. */
type Found = { candidate: { roadAddr: string; jibunAddr: string }; parcel: Record<string, string | null> };

const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

export default function ApplyForm({ prefill }: { prefill: ApplyPrefill }) {
  const [address, setAddress] = useState(prefill.address);
  const [parcel, setParcel] = useState(prefill.parcel);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [cPrivacy, setCPrivacy] = useState(false);
  const [cThird, setCThird] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ caseNo: string | null; via: string } | null>(null);

  const phoneNorm = normalizePhone(phone);
  const phoneOk = phoneNorm != null;
  const ready = address.trim().length >= 5 && name.trim() && phoneOk && cPrivacy && cThird;

  async function search() {
    if (q.trim().length < 2) return;
    setSearching(true); setError("");
    try { setFound(await api<Found[]>(`/api/address?q=${encodeURIComponent(q.trim())}`)); }
    catch (err) { setError((err as Error).message); setFound(null); }
    finally { setSearching(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ caseNo: string | null; via: string }>("/api/cases", {
        body: {
          ...(parcel ? { parcel } : {}),
          address: address.trim(),
          ...(prefill.buildingType ? { buildingType: prefill.buildingType } : {}),
          violationSummary: prefill.violationSummary.slice(0, 500),
          ...(prefill.estViolationArea > 0 ? { estViolationArea: Math.round(prefill.estViolationArea * 100) / 100 } : {}),
          completedByCutoff: prefill.completedByCutoff,
          note: note.trim() || undefined,
          ownerName: name.trim(),
          ownerPhone: phoneNorm,
          consentPrivacy: true,
          consentThirdParty: true,
          ...(prefill.selfCheck ? { selfCheck: prefill.selfCheck } : {}),
        },
      });
      setDone(r);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="card applied">
        <div className="applied-head">
          <span className="j-stamp">접수 완료</span>
          <h2>상담 신청이 접수되었습니다</h2>
          {done.caseNo && <p className="applied-no">접수번호 <strong>{done.caseNo}</strong></p>}
        </div>
        <p className="sub">이제 아래 순서로 진행됩니다. 지금은 <strong>담당 건축사를 정하는 중</strong>이고, 정해지면 입력하신 연락처로 전화드립니다.</p>
        <JourneyMap stage="submitted" compact />
        {done.via === "cookie" && (
          <div className="note warn">
            로그인 없이 접수했으므로 <strong>이 브라우저에서만</strong> 진행 상황을 볼 수 있습니다. 접수번호를 메모해 두세요. 연락은 전화로 드립니다.
          </div>
        )}
        <div className="ns-actions">
          <Link className="btn" href="/my">내 접수에서 진행 보기</Link>
          <Link className="btn line" href="/">처음 화면</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="card no-print">
      <h2>건축사 상담 신청</h2>
      <JourneyStrip stage="check" />
      <p className="sub">신청하면 위 순서대로 진행됩니다. 이 진단 결과를 그대로 건축사사무소에 보냅니다. 로그인은 필요 없습니다. 상담 신청은 무료이며, 수임·비용은 건축사와 계약할 때 정해집니다.</p>
      {kstToday() < "2026-12-17" && (
        <div className="note info">특별법은 <strong>2026년 12월 17일</strong>부터 시행됩니다. 지금은 상담 신청만 받고, 시·군·구청 신고는 시행일 이후에 건축사가 진행합니다.</div>
      )}
      {error && <div className="note bad">{error}</div>}
      <form onSubmit={submit}>
        {!prefill.parcel && (
          <div className="f" style={{ marginBottom: 12 }}>
            <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>건물 주소 찾기</span>
            <div style={{ display: "flex", gap: 8 }}>
              <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 연남로5길 24, 연남동 504-42"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} />
              <button type="button" className="btn ghost" disabled={searching || q.trim().length < 2} onClick={search}>{searching ? "찾는 중…" : "찾기"}</button>
            </div>
            {found && found.length === 0 && <small style={{ display: "block", color: "var(--faint)", marginTop: 4 }}>찾는 주소가 없습니다. 아래에 직접 적어 주세요.</small>}
            {found && found.length > 0 && (
              <div style={{ border: "1px solid var(--line)", borderRadius: 7, marginTop: 6, maxHeight: 220, overflow: "auto", background: "#fff" }}>
                {found.slice(0, 10).map((f, i) => (
                  <button type="button" key={i} className="opt plain" style={{ border: 0, borderBottom: "1px solid var(--line)", borderRadius: 0, minHeight: 0, padding: "10px 12px" }}
                    onClick={() => { setAddress(siteAddress(f.candidate.roadAddr, f.candidate.jibunAddr).slice(0, 200)); setParcel(f.parcel); setFound(null); }}>
                    <span style={{ fontSize: 15 }}>{f.candidate.roadAddr}<span className="d">지번 {f.candidate.jibunAddr}</span></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <label className="f"><span>건물 주소</span>
          <input type="text" value={address} maxLength={200} onChange={(e) => { setAddress(e.target.value); if (!e.target.value.trim()) setParcel(prefill.parcel); }} placeholder="도로명 또는 지번 주소 (동·호수까지)" />
          {!parcel && <small>위에서 찾아 고르면 건축사가 건축물대장을 바로 불러올 수 있습니다. 찾기 어려우면 직접 적어 주세요.</small>}
        </label>
        <div className="grid2">
          <label className="f"><span>소유자 성명</span>
            <input type="text" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
          <label className="f"><span>연락처</span>
            <input type="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} onBlur={() => phoneNorm && setPhone(phoneNorm)} placeholder="010-1234-5678" autoComplete="tel" />
            {phone && !phoneOk && <small style={{ color: "var(--bad)" }}>휴대폰이나 집 전화번호를 숫자로 적어 주세요 (예: 010-1234-5678)</small>}
          </label>
        </div>
        <label className="f"><span>남기실 말씀 (선택)</span>
          <textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="연락 가능한 시간, 건물 사정 등" />
        </label>
        <p className="small" style={{ margin: "4px 0 10px" }}>{ASSIGNMENT_NOTICE}</p>
        <label className="check"><input type="checkbox" checked={cPrivacy} onChange={(e) => setCPrivacy(e.target.checked)} />
          <span>[필수] 개인정보 수집·이용에 동의합니다.</span></label>
        <details className="consent">
          <summary>수집·이용 내용 보기</summary>
          <dl className="facts">
            <dt>목적</dt><dd>{PRIVACY_CONSENT.purpose}</dd>
            <dt>항목</dt><dd>{PRIVACY_CONSENT.items}</dd>
            <dt>보유 기간</dt><dd>{PRIVACY_CONSENT.retention}</dd>
            <dt>거부할 권리</dt><dd>{PRIVACY_CONSENT.refusal}</dd>
          </dl>
        </details>
        <label className="check"><input type="checkbox" checked={cThird} onChange={(e) => setCThird(e.target.checked)} />
          <span>[필수] 배정된 건축사사무소에 위 정보를 제공하는 데 동의합니다.</span></label>
        <details className="consent">
          <summary>제3자 제공 내용 보기</summary>
          <dl className="facts">
            <dt>받는 곳</dt><dd>{THIRD_PARTY_CONSENT.recipient} (<Link href="/offices" target="_blank">목록 보기</Link>)</dd>
            <dt>목적</dt><dd>{THIRD_PARTY_CONSENT.purpose}</dd>
            <dt>항목</dt><dd>{THIRD_PARTY_CONSENT.items}</dd>
            <dt>보유 기간</dt><dd>{THIRD_PARTY_CONSENT.retention}</dd>
            <dt>거부할 권리</dt><dd>{THIRD_PARTY_CONSENT.refusal}</dd>
          </dl>
        </details>
        <p className="small muted" style={{ margin: "8px 0 0" }}>신청하면 <Link href="/terms" target="_blank">이용약관</Link>에 동의하는 것으로 봅니다. 자세한 내용은 <Link href="/privacy" target="_blank">개인정보처리방침</Link>을 확인하세요.</p>
        <div className="actions" style={{ justifyContent: "flex-end" }}>
          <button className="btn" disabled={busy || !ready}>{busy ? "접수 중…" : "상담 신청하기"}</button>
        </div>
      </form>
    </section>
  );
}
