import AdminHome from "./AdminHome";

export const metadata = { title: "관리 · 양성화 자가진단" };
export const dynamic = "force-dynamic";

export default function AdminPage() {
  return (
    <main className="wrap wide">
      <header className="site"><h1>관리</h1></header>
      <AdminHome />
    </main>
  );
}
