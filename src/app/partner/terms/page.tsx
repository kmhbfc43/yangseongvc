import Link from "next/link";
import { SITE } from "@/site";
import { PARTNER_TERMS_REVIEWED, PARTNER_TERMS_VERSION, partnerTerms } from "@/partnerTerms";

export const metadata = { title: "참여 사무소 이용약관 · 양성화 자가진단", alternates: { canonical: "/partner/terms" } };

export default function PartnerTermsPage() {
  const operator = SITE.operator.officeName || "운영 건축사사무소";
  return (
    <main className="wrap legal">
      <header className="site"><h1>참여 건축사사무소 이용약관</h1><p>버전 {PARTNER_TERMS_VERSION}</p></header>
      {!PARTNER_TERMS_REVIEWED && (
        <div className="note warn">이 약관은 초안입니다. 운영 사무소의 법률 검토를 마친 뒤 확정되며, 확정될 때 다시 동의를 받습니다.</div>
      )}
      <section className="card">
        {partnerTerms(operator).map((a) => (
          <div key={a.title}>
            <h3>{a.title}</h3>
            {a.body.length === 1 ? <p>{a.body[0]}</p> : <ol>{a.body.map((b) => <li key={b}>{b}</li>)}</ol>}
          </div>
        ))}
      </section>
      <p><Link href="/partner">← 건축사사무소 화면으로</Link></p>
    </main>
  );
}
