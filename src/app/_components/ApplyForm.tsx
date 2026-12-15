"use client";
import Link from "next/link";
import { useState } from "react";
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
export default function ApplyForm({ prefill }: { prefill: ApplyPrefill }) {
  const [address, setAddress] = useState(prefill.address);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [cPrivacy, setCPrivacy] = useState(false);
  const [cThird, setCThird] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ caseNo: string | null; via: string } | null>(null);

  const phoneOk = /^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(phone.trim());
  const ready = address.trim().length >= 5 && name.trim() && phoneOk && cPrivacy && cThird;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ caseNo: string | null; via: string }>("/api/cases", {
        body: {
          ...(prefill.parcel ? { parcel: prefill.parcel } : {}),
          address: address.trim(),
          ...(prefill.buildingType ? { buildingType: prefill.buildingType } : {}),
          violationSummary: prefill.violationSummary.slice(0, 500),
          ...(prefill.estViolationArea > 0 ? { estViolationArea: Math.round(prefill.estViolationArea * 100) / 100 } : {}),
          completedByCutoff: prefill.completedByCutoff,
          note: note.trim() || undefined,
          ownerName: name.trim(),
          ownerPhone: phone.trim(),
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
      <section className="card">
        <h2>상담 신청이 접수되었습니다</h2>
        {done.caseNo && <p style={{ fontSize: 20, fontWeight: 700, margin: "6px 0" }}>접수번호 {done.caseNo}</p>}
        <p className="sub">
          담당 건축사가 정해지면 입력하신 연락처로 연락드립니다. 진행 상황은 <Link href="/my">내 접수</Link>에서 확인할 수 있습니다.
        </p>
        {done.via === "cookie" && (
          <div className="note warn" style={{ marginBottom: 0 }}>
            로그인 없이 접수했으므로 <strong>이 브라우저에서만</strong> 진행 상황을 볼 수 있습니다. 브라우저 기록(쿠키)을 지우거나 다른 기기에서는 조회되지 않으니 접수번호를 메모해 두세요. 연락은 전화로 드립니다.
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card no-print">
      <h2>건축사 상담 신청</h2>
      <p className="sub">이 진단 결과를 그대로 건축사사무소에 보냅니다. 로그인은 필요 없습니다. 상담 신청은 무료이며, 수임·비용은 건축사와 계약할 때 정해집니다.</p>
      {error && <div className="note bad">{error}</div>}
      <form onSubmit={submit}>
        <label className="f"><span>건물 주소</span>
          <input type="text" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} placeholder="도로명 또는 지번 주소" />
          {!prefill.parcel && <small>주소 검색 없이 진단하셨습니다. 정확한 주소를 적어 주세요.</small>}
        </label>
        <div className="grid2">
          <label className="f"><span>소유자 성명</span>
            <input type="text" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
          <label className="f"><span>연락처</span>
            <input type="tel" value={phone} maxLength={14} onChange={(e) => setPhone(e.target.value)} placeholder="010-1234-5678" autoComplete="tel" />
            {phone && !phoneOk && <small style={{ color: "var(--bad)" }}>전화번호 형식을 확인해 주세요</small>}
          </label>
        </div>
        <label className="f"><span>남기실 말씀 (선택)</span>
          <textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="연락 가능한 시간, 건물 사정 등" />
        </label>
        <label className="check"><input type="checkbox" checked={cPrivacy} onChange={(e) => setCPrivacy(e.target.checked)} />
          <span>[필수] 개인정보 수집·이용에 동의합니다. <span className="muted small">(항목: 성명, 연락처, 건물 주소 · 목적: 양성화 상담 및 신고 대행 연결 · 보유: 상담 종료 또는 신고 완료 후 3년)</span></span></label>
        <label className="check"><input type="checkbox" checked={cThird} onChange={(e) => setCThird(e.target.checked)} />
          <span>[필수] 상담을 맡는 건축사사무소에 위 정보를 제공하는 데 동의합니다.</span></label>
        <div className="actions" style={{ justifyContent: "flex-end" }}>
          <button className="btn" disabled={busy || !ready}>{busy ? "접수 중…" : "상담 신청하기"}</button>
        </div>
      </form>
    </section>
  );
}
