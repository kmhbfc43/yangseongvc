"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const KAKAO = process.env.NEXT_PUBLIC_KAKAO_LOGIN === "1";

export default function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState(linkError ? "로그인 링크가 만료되었거나 이미 사용되었습니다. 다시 요청한 뒤 메일의 번호를 입력해 주세요." : "");
  const redirect = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect() } });
    setBusy(false);
    if (error) setError(/rate|seconds/i.test(error.message) ? "요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요." : "메일을 보내지 못했습니다. 주소를 확인해 주세요.");
    else setSent(true);
  }

  // 메일의 번호로 로그인: 링크를 다른 서버(메신저 미리보기·메일 검사)가 먼저 열어도 상관없고, 다른 기기에서 메일을 봐도 됨
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabaseBrowser().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError(/expired|invalid/i.test(error.message) ? "번호가 맞지 않거나 만료되었습니다. 가장 최근 메일의 번호인지 확인하거나 다시 요청해 주세요." : "로그인하지 못했습니다. 다시 시도해 주세요.");
    else window.location.href = next;
  }

  async function kakao() {
    setError("");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({ provider: "kakao", options: { redirectTo: redirect() } });
    if (error) setError("카카오 로그인을 시작하지 못했습니다.");
  }

  return (
    <section className="card" style={{ maxWidth: 460 }}>
      <h2>로그인</h2>
      <p className="sub">건축사사무소와 관리자는 로그인이 필요합니다. 상담을 신청하는 소유자는 로그인 없이 상담 신청과 조회가 가능합니다.</p>
      {error && <div className="note bad">{error}</div>}
      {sent ? (
        <>
          <div className="note info"><strong>{email}</strong>로 로그인 메일을 보냈습니다. 메일에 있는 <strong>번호</strong>를 아래에 입력하세요. 메일이 안 보이면 스팸함을 확인하세요.</div>
          <form onSubmit={verifyCode}>
            <label className="f"><span>메일의 번호</span>
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" style={{ letterSpacing: 4, fontSize: 20 }} />
            </label>
            <button className="btn" disabled={busy || code.length < 6} style={{ width: "100%" }}>{busy ? "확인 중…" : "로그인"}</button>
          </form>
          <p className="small muted" style={{ marginTop: 10 }}>메일의 링크를 카카오톡 등 메신저에 붙여 넣으면 미리보기가 링크를 먼저 써 버려 로그인이 안 될 수 있습니다. 번호를 쓰면 어느 기기에서 메일을 봐도 됩니다.</p>
          <button className="btn line" type="button" onClick={() => { setSent(false); setCode(""); }} style={{ width: "100%", marginTop: 6 }}>메일 다시 받기</button>
        </>
      ) : (
        <form onSubmit={sendLink}>
          <label className="f"><span>이메일</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" />
          </label>
          <button className="btn" disabled={busy || !email.includes("@")} style={{ width: "100%" }}>{busy ? "보내는 중…" : "로그인 메일 받기"}</button>
        </form>
      )}
      {KAKAO && (
        <button className="btn kakao" onClick={kakao} style={{ width: "100%", marginTop: 10 }}>카카오로 계속하기</button>
      )}
    </section>
  );
}
