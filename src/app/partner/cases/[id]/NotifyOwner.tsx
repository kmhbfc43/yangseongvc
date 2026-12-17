"use client";
/**
 * 건축주에게 진행 단계 알리기.
 * 지금: 건축사 휴대폰의 문자·카카오톡으로 미리 써 둔 안내를 보냄 (플랫폼은 문자 서비스를 쓰지 않음).
 * 나중: 카카오 알림톡 연결 뒤 단계가 바뀔 때 자동 발송 (준비 중).
 */
import { useState } from "react";
import { journeyStageLabel, OWNER_NEXT } from "../../../_components/Journey";
import { shareLink } from "../../../_components/ResultShare";

export function ownerMessage(p: { ownerName: string; caseNo: string; stage: string; officeName?: string; filedAt?: string | null }) {
  const guide = p.stage === "filed" && p.filedAt ? `${p.filedAt}에 관할 시·군·구청에 신고했습니다.` : OWNER_NEXT[p.stage] ?? "";
  return [
    "[특정건축물 양성화] 진행 단계 안내",
    "",
    `${p.ownerName}님, 접수번호 ${p.caseNo}의 진행 단계를 알려 드립니다.`,
    `■ 현재 단계: ${journeyStageLabel(p.stage)}`,
    guide ? `■ 안내: ${guide}` : null,
    "",
    `진행 상황 보기: ${shareLink("/my")}`,
    p.officeName ? `담당: ${p.officeName}` : null,
  ].filter((x): x is string => x !== null).join("\n");
}

export default function NotifyOwner({ phone, ownerName, caseNo, stage, officeName, filedAt, highlight }: {
  phone: string; ownerName: string; caseNo: string; stage: string; officeName?: string; filedAt?: string | null; highlight?: boolean;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [soon, setSoon] = useState(false);
  const text = ownerMessage({ ownerName, caseNo, stage, officeName, filedAt });
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const smsHref = `sms:${phone.replace(/[^\d+]/g, "")}${ios ? "&" : "?"}body=${encodeURIComponent(text)}`;

  async function share() {
    setMsg(null);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as Error)?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(text); setMsg("안내 문구를 복사했습니다. 카카오톡 대화창에 붙여 넣어 보내세요."); }
    catch { setMsg("복사하지 못했습니다. 아래 문구를 길게 눌러 복사하세요."); }
  }

  return (
    <div className={`notify${highlight ? " hl" : ""}`}>
      <div className="notify-head">
        <strong>{highlight ? "단계를 바꿨습니다 — 건축주에게 알리세요" : "건축주에게 알리기"}</strong>
        <span className="small muted">{ownerName} · {phone}</span>
      </div>
      <pre className="notify-text">{text}</pre>
      <div className="actions" style={{ justifyContent: "flex-start", margin: 0 }}>
        <a className="btn small" href={smsHref}>문자로 보내기</a>
        <button type="button" className="btn small ghost" onClick={share}>카카오톡 등으로 보내기</button>
        <button type="button" className="btn small ghost" onClick={() => setSoon((x) => !x)}>자동 알림 (카카오 알림톡)</button>
      </div>
      {msg && <p className="small" role="status" style={{ margin: "8px 0 0" }}>{msg}</p>}
      {soon && <p className="note info" role="status" style={{ margin: "10px 0 0" }}>곧 제공됩니다. 카카오 알림톡을 연결하면 단계가 바뀔 때마다 건축주에게 자동으로 안내가 갑니다. 그때까지는 위 버튼으로 휴대폰에서 직접 보내 주세요.</p>}
    </div>
  );
}
