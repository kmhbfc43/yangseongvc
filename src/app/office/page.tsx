import OfficeHome from "./OfficeHome";

export const metadata = { title: "건축사사무소 · 양성화 자가진단" };
export const dynamic = "force-dynamic";

export default function OfficePage() {
  return (
    <main className="wrap">
      <header className="site"><h1>건축사사무소</h1><p>상담 신청을 받아 수임하고 진행 상황을 관리합니다.</p></header>
      <OfficeHome />
    </main>
  );
}
