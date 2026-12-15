import MyCases from "./MyCases";

export const metadata = { title: "내 접수 · 양성화 자가진단" };
export const dynamic = "force-dynamic";

export default function MyPage() {
  return (
    <main className="wrap">
      <header className="site"><h1>내 접수</h1><p>상담 신청한 건물의 진행 상황입니다.</p></header>
      <MyCases />
    </main>
  );
}
