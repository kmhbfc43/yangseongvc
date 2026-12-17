"use client";
import { useEffect, useState } from "react";
import { SITE_URL } from "@/seo";

/** 공유 문구에 쓰는 사이트 주소. 퓨니코드(xn--) 대신 한글 주소로 보여 줍니다. */
export function shareLink(path: string) {
  const host = SITE_URL.hostname === "xn--yk3bv0txji.kr" ? "특조법.kr" : SITE_URL.host;
  return `https://${host}${path}`;
}

/** 공유 문구: 빈 줄은 빼고 한 줄씩. */
export function shareText(lines: (string | false | null | undefined)[]) {
  return lines.filter(Boolean).join("\n");
}

/** 결과 화면 아래 「결과 보내기」「인쇄 / PDF 저장」 버튼. */
export function ResultShare({ title, text }: { title: string; text: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [manual, setManual] = useState(false);

  async function share() {
    setMsg(null);
    // 휴대폰: 기본 공유 창(카카오톡·문자 등). 링크는 본문에 들어 있어 어느 앱에서도 같이 보입니다.
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try { await navigator.share({ title, text }); return; }
      catch (e) { if ((e as Error)?.name === "AbortError") return; /* 안 되면 복사로 */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      setMsg("결과를 복사했습니다. 카카오톡이나 문자 창에 붙여 넣어 보내세요.");
    } catch {
      setManual(true);
    }
  }

  return (
    <section className="card share no-print">
      <h2>결과 공유·인쇄</h2>
      <p className="sub" style={{ marginTop: 0 }}>가족에게 보내거나 종이로 뽑아 두면 상담할 때 편합니다.</p>
      <div className="share-btns">
        <button type="button" className="btn big" onClick={share}>
          <ShareIcon /> 결과 보내기
        </button>
        <button type="button" className="btn big line" onClick={() => window.print()}>
          <PrintIcon /> 인쇄 / PDF 저장
        </button>
      </div>
      {msg && <p className="note ok" role="status" style={{ marginTop: 12 }}>{msg}</p>}
      {manual && (
        <div style={{ marginTop: 12 }}>
          <p className="small muted" style={{ margin: "0 0 6px" }}>아래 글을 길게 눌러 복사해 보내세요.</p>
          <textarea readOnly value={text} rows={Math.min(10, text.split("\n").length + 1)} onFocus={(e) => e.currentTarget.select()} style={{ width: "100%", fontSize: 15 }} />
        </div>
      )}
    </section>
  );
}

/** 인쇄할 때만 보이는 머리글. */
export function PrintHead({ kind }: { kind: string }) {
  // 접힌 「계산 과정 보기」 등은 인쇄에 안 나오므로, 인쇄하는 동안만 펼칩니다 (Ctrl+P 포함).
  useEffect(() => {
    const opened: HTMLDetailsElement[] = [];
    const before = () => document.querySelectorAll<HTMLDetailsElement>(".quiz details:not([open])").forEach((d) => { if (!d.closest(".no-print")) { d.open = true; opened.push(d); } });
    const after = () => { opened.splice(0).forEach((d) => { d.open = false; }); };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
  const d = new Date();
  const date = `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  return (
    <div className="print-only print-head">
      <strong>양성화 자가진단 · {kind} 결과</strong>
      <span>{date} · {shareLink("")}</span>
    </div>
  );
}

function ShareIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>;
}
function PrintIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></svg>;
}
