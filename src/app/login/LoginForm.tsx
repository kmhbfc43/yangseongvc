"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const KAKAO = process.env.NEXT_PUBLIC_KAKAO_LOGIN === "1";

export default function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(linkError ? "로그인 링크가 만료되었거나 이미 사용되었습니다. 다시 요청해 주세요." : "");
  const redirect = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect() } });
    setBusy(false);
    if (error) setError(/rate|seconds/i.test(error.message) ? "요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요." : "메일을 보내지 못했습니다. 주소를 확인해 주세요.");
    else setSent(true);
  }

  async function kakao() {
    setError("");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({ provider: "kakao", options: { redirectTo: redirect() } });
    if (error) setError("카카오 로그인을 시작하지 못했습니다.");
  }

  return (
    <section className="card" style={{ maxWidth: 460 }}>
      <h2>로그인</h2>
      <p className="sub">건축사사무소와 관리자는 로그인이 필요합니다. 민원인은 로그인 없이 상담 신청과 조회가 가능합니다.</p>
      {error && <div className="note bad">{error}</div>}
      {sent ? (
        <div className="note info"><strong>{email}</strong>로 로그인 링크를 보냈습니다. 메일의 링크를 이 브라우저에서 열어 주세요. 메일이 안 보이면 스팸함을 확인하세요.</div>
      ) : (
        <form onSubmit={sendLink}>
          <label className="f"><span>이메일</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" />
          </label>
          <button className="btn" disabled={busy || !email.includes("@")} style={{ width: "100%" }}>{busy ? "보내는 중…" : "로그인 링크 받기"}</button>
        </form>
      )}
      {KAKAO && (
        <button className="btn kakao" onClick={kakao} style={{ width: "100%", marginTop: 10 }}>카카오로 계속하기</button>
      )}
    </section>
  );
}
