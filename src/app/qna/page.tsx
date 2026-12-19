import Link from "next/link";
import { answerText, nodeItems, QNA, QNA_BY_ID, QNA_TREE, VERDICT_LABEL, type QnaNode } from "@/content/qna";
import { abs, pageMeta } from "@/seo";
import { QnaSearch } from "./QnaSearch";

export const metadata = pageMeta("/qna", "양성화 질의응답 · 특정건축물 특별조치법 가이드라인 문답",
  "모아타운, 옥탑 증축, 방 쪼개기, 맹지, 주차장, 직권취소까지. 국토부 가이드라인 질의응답·법제처 해석례·판례를 질문별로 정리했습니다.");

const updated = QNA.reduce((m, x) => (x.updated > m ? x.updated : m), "");

function Items({ ids }: { ids: string[] }) {
  return (
    <ul className="qna-list">
      {ids.map((id) => { const x = QNA_BY_ID[id]!; return (
        <li key={id}><Link href={`/qna/${id}`}>
          <span className={`pill v-${x.verdict}`}>{VERDICT_LABEL[x.verdict]}</span>
          <strong>{x.q}</strong><span className="qna-short">{x.short}</span>
        </Link></li>
      ); })}
    </ul>
  );
}

function Node({ n }: { n: QnaNode }) {
  return (
    <section id={n.id} className="qna-cat">
      <h2>{n.title} <span className="small muted">{nodeItems(n).length}</span></h2>
      {n.desc && <p className="muted">{n.desc}</p>}
      {n.items && <Items ids={n.items} />}
      {n.children?.map((c) => (
        <div key={c.id} id={`${n.id}-${c.id}`} className="qna-sub">
          <h3>{c.title}</h3>
          {c.items && <Items ids={c.items} />}
        </div>
      ))}
    </section>
  );
}

export default function QnaPage() {
  const ld = [
    { "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "ko-KR",
      mainEntity: QNA.map((x) => ({ "@type": "Question", name: x.q, url: abs(`/qna/${x.id}`),
        acceptedAnswer: { "@type": "Answer", text: answerText(x) } })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "홈", item: abs("/") },
      { "@type": "ListItem", position: 2, name: "질의응답", item: abs("/qna") },
    ] },
  ];
  return (
    <main className="wrap qna">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <header className="site">
        <h1>양성화 질의응답</h1>
        <p>국토교통부 가이드라인 질의응답, 법제처 해석례, 행정심판·판례를 질문별로 정리했습니다. 결론부터 보고, 근거는 각 질문에서 확인하세요.</p>
      </header>
      <QnaSearch>
        <div className="qna-layout">
          <nav className="qna-toc" aria-label="질문 분류">
            <ol>
              {QNA_TREE.map((n) => (
                <li key={n.id}><a href={`#${n.id}`}>{n.title}</a>
                  {n.children && <ol>{n.children.map((c) => <li key={c.id}><a href={`#${n.id}-${c.id}`}>{c.title}</a></li>)}</ol>}
                </li>
              ))}
            </ol>
          </nav>
          <div>{QNA_TREE.map((n) => <Node key={n.id} n={n} />)}</div>
        </div>
      </QnaSearch>
      <section className="card qna-cta">
        <p><strong>우리 집이 해당하는지 바로 확인해 보세요.</strong> 주소와 몇 가지 질문으로 대상 여부와 예상 비용을 알려 드립니다.</p>
        <Link className="btn" href="/check">1분 자가진단</Link>
      </section>
      <p className="small muted">마지막 정리 {updated.replaceAll("-", ".")} · 참고용 정리이며, 최종 판단은 관할 시·군·구청이 합니다.</p>
    </main>
  );
}
