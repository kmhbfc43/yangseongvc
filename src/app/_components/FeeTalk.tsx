"use client";
/**
 * 계약 전 보수 협의: 소유자의 조정 요청 → 건축사의 답 (금액 수정 또는 유지). 회차마다 기록이 남고,
 * 금액은 소유자가 서명할 때 확정된다. 소유자 화면(내 접수)과 건축사 사건 화면이 함께 쓴다.
 */
import { useState } from "react";
import type { FeeRequest } from "@/server/cases";
import { api, fmtDateTime, won } from "./api";

const parseWon = (s: string) => { const n = Math.round(Number(s.replace(/[,\s원]/g, ""))); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null; };

/** 협의 내역 (회차 순) */
export function FeeHistory({ requests }: { requests: FeeRequest[] }) {
  if (!requests.length) return null;
  return (
    <div className="fee-talk">
      <strong className="small">보수 협의 내역</strong>
      <ol>
        {requests.map((r) => (
          <li key={r.round}>
            <div className="small">
              <span className="muted">{r.round}차 · {fmtDateTime(r.created_at)}</span> 소유자 요청: 제안 {won(r.proposed_fee_krw)}
              {r.requested_fee_krw != null && <> → 희망 <strong>{won(r.requested_fee_krw)}</strong></>}
              {r.reason && <div style={{ whiteSpace: "pre-wrap" }}>&ldquo;{r.reason}&rdquo;</div>}
            </div>
            {r.status === "answered" && (
              <div className="small fee-answer">
                <span className="muted">{r.answered_at ? fmtDateTime(r.answered_at) : ""}</span> 건축사 답:{" "}
                {r.answer_fee_krw != null && r.answer_fee_krw !== r.proposed_fee_krw
                  ? <>금액을 <strong>{won(r.answer_fee_krw)}</strong>으로 고쳐 다시 제안</>
                  : <>현재 금액 {r.answer_fee_krw != null ? won(r.answer_fee_krw) : ""} 유지</>}
                {r.answer_note && <div style={{ whiteSpace: "pre-wrap" }}>&ldquo;{r.answer_note}&rdquo;</div>}
              </div>
            )}
            {r.status === "open" && <div className="small fee-answer"><span className="pill warn" style={{ marginLeft: 0 }}>건축사 답 기다리는 중</span></div>}
            {r.status === "closed" && <div className="small fee-answer muted">답 없이 닫힘 (서명 또는 배정 변경)</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 소유자: 조정 요청 보내기 */
export function FeeRequestForm({ caseId, currentFee, onDone }: { caseId: string; currentFee: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [fee, setFee] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const feeNum = parseWon(fee);
  const ok = (feeNum != null || reason.trim().length > 0) && !(fee.trim() && feeNum == null);
  if (!open) return <button className="btn small ghost" onClick={() => setOpen(true)}>금액 조정 요청</button>;
  return (
    <div className="fee-form">
      <p className="small" style={{ margin: "0 0 8px" }}>제안 금액 {won(currentFee)}에 대해 희망 금액이나 궁금한 점을 보내면 건축사가 금액을 고치거나 이유를 답합니다. 서명하기 전까지 금액은 바뀔 수 있습니다.</p>
      {error && <div className="note bad">{error}</div>}
      <label className="f"><span>희망 금액 (원, 선택)</span>
        <input type="text" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="예: 2,500,000" />
        {feeNum != null && <small>{won(feeNum)}</small>}
      </label>
      <label className="f"><span>사유나 질문 (선택)</span>
        <textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 도면 범위를 줄일 수 있는지 궁금합니다" />
      </label>
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button className="btn small" disabled={busy || !ok} onClick={async () => {
          setBusy(true); setError("");
          try {
            await api(`/api/cases/${caseId}/contract/adjust`, { body: { ...(feeNum != null ? { feeKrw: feeNum } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) } });
            setOpen(false); setFee(""); setReason(""); onDone();
          } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
        }}>{busy ? "보내는 중…" : "요청 보내기"}</button>
        <button className="btn small ghost" disabled={busy} onClick={() => setOpen(false)}>닫기</button>
      </div>
    </div>
  );
}

/** 건축사: 열린 조정 요청에 답하기 */
export function FeeAnswerForm({ caseId, open, currentFee, onDone }: { caseId: string; open: FeeRequest; currentFee: number; onDone: () => void }) {
  const [fee, setFee] = useState(open.requested_fee_krw != null ? String(open.requested_fee_krw) : String(currentFee));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const feeNum = parseWon(fee);
  async function send(keep: boolean) {
    if (!keep && (feeNum == null || feeNum <= 0)) return;
    setBusy(true); setError("");
    try {
      await api(`/api/cases/${caseId}/contract/answer`, { body: { ...(keep ? {} : { newFeeKrw: feeNum }), ...(note.trim() ? { note: note.trim() } : {}) } });
      onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="note warn fee-form">
      <strong>소유자가 금액 조정을 요청했습니다 ({open.round}차)</strong>
      <div className="small">제안 {won(open.proposed_fee_krw)}{open.requested_fee_krw != null && <> → 희망 <strong>{won(open.requested_fee_krw)}</strong></>}</div>
      {open.reason && <div className="small" style={{ whiteSpace: "pre-wrap" }}>&ldquo;{open.reason}&rdquo;</div>}
      {error && <div className="note bad">{error}</div>}
      <div className="grid2" style={{ marginTop: 8 }}>
        <label className="f"><span>다시 제안할 금액 (원)</span>
          <input type="text" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
          {feeNum != null && <small>{won(feeNum)}</small>}
        </label>
        <label className="f"><span>답변 (소유자에게 보임)</span>
          <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 도면 범위를 줄여 조정했습니다" />
        </label>
      </div>
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button className="btn small" disabled={busy || feeNum == null || feeNum <= 0 || feeNum === currentFee} onClick={() => send(false)}>이 금액으로 다시 제안</button>
        <button className="btn small ghost" disabled={busy} onClick={() => send(true)}>현재 금액 {won(currentFee)} 유지하고 답하기</button>
      </div>
    </div>
  );
}
