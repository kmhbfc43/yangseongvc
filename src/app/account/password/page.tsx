import { redirect } from "next/navigation";
import { supabaseForRequest } from "@/lib/supabase/server";
import { getMe } from "@/server/me";
import PasswordForm from "./PasswordForm";

export const metadata = { title: "비밀번호 · 양성화 자가진단", robots: { index: false } };
export const dynamic = "force-dynamic";

/** 로그인한 사람이 자기 비밀번호를 만들거나 바꾸는 곳. 비밀번호는 브라우저에서 Supabase로 바로 가고 이 서버를 거치지 않음 */
export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") && !sp.next.startsWith("/\\") ? sp.next : "/go";
  const me = await getMe(await supabaseForRequest());
  if (!me.user) redirect(`/login?next=${encodeURIComponent(`/account/password?next=${encodeURIComponent(next)}`)}`);
  return (
    <main className="wrap">
      <PasswordForm email={me.user.email ?? ""} next={next} />
    </main>
  );
}
