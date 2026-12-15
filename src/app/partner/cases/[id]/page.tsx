import CaseWorkspace from "./CaseWorkspace";

export const metadata = { title: "사건 · 건축사사무소" };
export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="wrap">
      <CaseWorkspace id={id} />
    </main>
  );
}
