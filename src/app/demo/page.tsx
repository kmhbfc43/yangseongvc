import DemoStart from "./DemoStart";

export const metadata = { title: "데모 둘러보기", robots: { index: false } };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ off?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="wrap">
      <DemoStart off={sp.off === "1"} />
    </main>
  );
}
