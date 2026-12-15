import Link from "next/link";
import { supabaseForRequest } from "@/lib/supabase/server";
import { getMe, type Me } from "@/server/me";

/** Top bar. Server component: reads the session cookie, so it never flashes a wrong state. */
export default async function Nav() {
  let me: Me = { user: null, role: null, offices: [] };
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    try { me = await getMe(await supabaseForRequest()); } catch { /* show signed-out nav */ }
  }
  return (
    <nav className="top no-print">
      <div className="inner">
        <Link href="/" className="brand">양성화 자가진단</Link>
        <div className="links">
          <Link href="/check">1분 자가진단</Link>
          <Link href="/my">내 접수</Link>
          {me.user && <Link href="/partner">건축사</Link>}
          {me.role === "admin" && <Link href="/admin">관리</Link>}
          {me.user && (
            <form action="/auth/signout" method="post" className="inline">
              <span className="who" title={me.user.email ?? ""}>{me.user.name || me.user.email}</span>
              <button className="btn link">로그아웃</button>
            </form>
          )}
        </div>
      </div>
    </nav>
  );
}
