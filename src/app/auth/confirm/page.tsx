export const metadata = { title: "로그인 확인", robots: { index: false } };

/**
 * 메일 링크가 도착하는 곳. 여기서는 로그인하지 않고 버튼만 보여 줌.
 * 메신저 미리보기·메일 보안 검사는 페이지를 열기만 하고 버튼을 누르지 않으므로 일회용 링크가 남아 있게 됨.
 */
export default async function Confirm({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> }) {
  const sp = await searchParams;
  const ok = !!sp.token_hash && /^[a-f0-9]{20,}$/i.test(sp.token_hash);
  return (
    <main className="wrap">
      <section className="card" style={{ maxWidth: 460 }}>
        <h2>로그인</h2>
        {ok ? (
          <form method="post" action="/auth/verify">
            <input type="hidden" name="token_hash" value={sp.token_hash} />
            <input type="hidden" name="type" value={sp.type ?? "email"} />
            <input type="hidden" name="next" value={sp.next ?? ""} />
            <p className="sub">아래 버튼을 누르면 로그인됩니다.</p>
            <button className="btn" style={{ width: "100%" }}>로그인하기</button>
          </form>
        ) : (
          <div className="note bad">링크가 올바르지 않습니다. 로그인 화면에서 다시 요청해 주세요. <a href="/login">로그인 화면</a></div>
        )}
      </section>
    </main>
  );
}
