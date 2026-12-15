import PartnerHome from "./PartnerHome";

export const metadata = { title: "참여 건축사사무소 · 양성화 자가진단", alternates: { canonical: "/partner" } };
export const dynamic = "force-dynamic";

export default function PartnerPage() {
  return (
    <main className="wrap">
      <header className="site"><h1>건축사사무소</h1><p>양성화 상담 요청에 수임 신청을 하고, 배정된 사건을 처리합니다.</p></header>
      <PartnerHome />
    </main>
  );
}
