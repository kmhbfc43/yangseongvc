import LoginForm from "./LoginForm";

export const metadata = { title: "로그인 · 양성화 자가진단" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/go";
  return (
    <main className="wrap">
      <LoginForm next={next} linkError={sp.error === "link"} />
      <p className="small muted" style={{ maxWidth: 460 }}>발표·시연용으로 실제 계정 없이 둘러보려면 <a href="/demo">데모 둘러보기</a>.</p>
    </main>
  );
}
