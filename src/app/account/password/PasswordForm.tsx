"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const MIN = 8;

export default function PasswordForm({ email, next }: { email: string; next: string }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pw.length < MIN) return setError(`비밀번호는 ${MIN}자 이상으로 정해 주세요.`);
    if (pw !== pw2) return setError("두 칸의 비밀번호가 다릅니다.");
    setBusy(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    setBusy(false);
    if (!error) { setDone(true); setPw(""); setPw2(""); return; }
    const code = (error as { code?: string }).code ?? "";
    if (code === "same_password" || /different from the old/i.test(error.message)) setError("지금 쓰는 비밀번호와 같습니다. 다른 비밀번호를 정해 주세요.");
    else if (code === "weak_password" || /weak|at least/i.test(error.message)) setError("비밀번호가 너무 쉽습니다. 더 길게, 숫자나 기호를 섞어 정해 주세요.");
    else if (code === "reauthentication_needed" || /reauthenticat/i.test(error.message)) setError("보안을 위해 다시 로그인해야 합니다. 로그아웃한 뒤 '메일 번호로 로그인'으로 들어와 다시 시도해 주세요.");
    else setError("비밀번호를 저장하지 못했습니다. 다시 시도해 주세요.");
  }

  return (
    <section className="card" style={{ maxWidth: 460 }}>
      <h2>비밀번호 만들기·바꾸기</h2>
      {done ? (
        <>
          <div className="note info">비밀번호를 저장했습니다. 다음부터는 <strong>{email}</strong>과 이 비밀번호로 로그인하세요.</div>
          <a className="btn" href={next} style={{ width: "100%", display: "block", textAlign: "center" }}>계속하기</a>
        </>
      ) : (
        <>
          <p className="sub"><strong>{email}</strong> 계정의 비밀번호를 정합니다. 만들어 두면 다음부터 메일을 기다리지 않고 바로 로그인할 수 있습니다.</p>
          {error && <div className="note bad">{error}</div>}
          <form onSubmit={save}>
            <input type="email" value={email} autoComplete="username" readOnly hidden />
            <label className="f"><span>새 비밀번호 ({MIN}자 이상)</span>
              <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={MIN} />
            </label>
            <label className="f"><span>새 비밀번호 확인</span>
              <input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" minLength={MIN} />
            </label>
            <button className="btn" disabled={busy || !pw || !pw2} style={{ width: "100%" }}>{busy ? "저장 중…" : "비밀번호 저장"}</button>
          </form>
          <a className="btn line" href={next} style={{ width: "100%", display: "block", textAlign: "center", marginTop: 10 }}>나중에 하기</a>
        </>
      )}
    </section>
  );
}
