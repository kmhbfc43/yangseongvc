import Link from "next/link";
import { supabaseForRequest } from "@/lib/supabase/server";

export const metadata = { title: "참여 건축사사무소 · 양성화 자가진단", alternates: { canonical: "/offices" } };
export const dynamic = "force-dynamic";

type Row = { name: string; representative_name: string; address: string | null; phone: string | null; service_sigungu: string[]; is_operator: boolean };

/** 상담이 배정될 수 있는 건축사사무소 (개인정보 제3자 제공 동의의 "제공받는 자") */
export default async function OfficesPage() {
  let rows: Row[] = [];
  let failed = false;
  try {
    const r = await (await supabaseForRequest()).rpc("public_offices");
    if (r.error) failed = true; else rows = (r.data ?? []) as Row[];
  } catch { failed = true; }
  return (
    <main className="wrap legal">
      <header className="site"><h1>참여 건축사사무소</h1><p>상담 신청이 배정될 수 있는 건축사사무소입니다.</p></header>
      <section className="card">
        <p className="sub">
          상담은 운영 건축사사무소가 직접 맡거나 아래 사무소 중 한 곳에 배정됩니다. 신청인의 정보는 배정된 한 곳에만 제공되며,
          계약 전에 「내 접수」에서 담당 사무소 이름을 확인할 수 있습니다.
        </p>
        {failed ? <div className="note bad">목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</div>
          : rows.length === 0 ? <p className="muted">등록된 사무소를 준비하고 있습니다.</p> : (
          <div className="scroll">
            <table className="t">
              <thead><tr><th>사무소</th><th>대표 건축사</th><th>주소·전화</th><th>수임 지역</th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.name + o.representative_name}>
                    <td><strong>{o.name}</strong>{o.is_operator && <span className="pill ok">운영</span>}</td>
                    <td>{o.representative_name}</td>
                    <td className="small">{o.address ?? ""}<div>{o.phone ?? ""}</div></td>
                    <td className="small">{o.service_sigungu.length ? o.service_sigungu.join(", ") : "전체"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p><Link href="/privacy">개인정보처리방침</Link> · <Link href="/terms">이용약관</Link></p>
    </main>
  );
}
