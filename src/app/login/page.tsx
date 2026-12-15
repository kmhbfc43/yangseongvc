import LoginForm from "./LoginForm";

export const metadata = { title: "로그인 · 양성화 자가진단" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  return (
    <main className="wrap">
      <LoginForm next={next} linkError={sp.error === "link"} />
    </main>
  );
}
