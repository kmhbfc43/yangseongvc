import Link from "next/link";
import { cookies } from "next/headers";
import { supabaseForRequest } from "@/lib/supabase/server";
import { getMe, type Me } from "@/server/me";
import { DEMO_COOKIE } from "@/demo/flag";
import { SITE, daysLeft, filingOpen } from "@/site";

/** Top bar. Server component: reads the session cookie, so it never flashes a wrong state. */
export default async function Nav() {
  const demo = (await cookies()).get(DEMO_COOKIE)?.value === "1";
  let me: Me = { user: null, role: null, offices: [] };
  if (!demo && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    try { me = await getMe(await supabaseForRequest()); } catch { /* show signed-out nav */ }
  }
  return (
    <>
      <nav className="top no-print">
        <div className="inner">
          <span className="brand-row">
            <Link href="/" className="brand">양성화 자가진단</Link>
            {filingOpen() && <span className="nav-due" title={`신고 마감 ${SITE.filingEnd.replace(/-/g, ".")}`}>마감 D-{daysLeft().toLocaleString("ko-KR")}</span>}
          </span>
          <div className="links">
            <Link href="/check">1분 자가진단</Link>
            <Link href="/diagnosis">정밀진단</Link>
            <Link href="/qna">질의응답</Link>
            <Link href="/my">내 접수</Link>
            {(demo || me.user) && <Link href="/partner">건축사</Link>}
            {(demo || me.role === "admin") && <Link href="/admin">관리</Link>}
            {demo ? (
              <Link href="/demo?off=1">데모 종료</Link>
            ) : me.user ? (
              <>
              <Link href="/account/password">비밀번호</Link>
              <form action="/auth/signout" method="post" className="inline">
                <span className="who" title={me.user.email ?? ""}>{me.user.name || me.user.email}</span>
                <button className="btn link">로그아웃</button>
              </form>
              </>
            ) : (
              <Link href="/login">로그인</Link>
            )}
          </div>
        </div>
      </nav>
      {demo && (
        <div className="demo-bar no-print">
          <strong>데모</strong> 예시 데이터로 모든 화면을 볼 수 있습니다. 실제 사건·개인정보는 보이지 않고, 바꾼 내용은 이 브라우저에만 남습니다.
          <Link href="/demo">처음 상태로</Link>
        </div>
      )}
    </>
  );
}
