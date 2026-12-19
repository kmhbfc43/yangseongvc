import Link from "next/link";
import { notFound } from "next/navigation";
import { answerText, nodeItems, QNA, QNA_BY_ID, qnaPath, VERDICT_LABEL } from "@/content/qna";
import { abs, pageMeta } from "@/seo";

export const dynamicParams = false;
export function generateStaticParams() { return QNA.map((x) => ({ id: x.id })); }

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const x = QNA_BY_ID[(await params).id];
  if (!x) return {};
  return { ...pageMeta(`/qna/${x.id}`, `${x.q} | 양성화 질의응답`, x.short), keywords: x.keywords };
}

/** 문단 안의 줄바꿈("\n·")은 목록으로 */
function Para({ t }: { t: string }) {
  const lines = t.split("\n");
  if (lines.length > 1 && lines.every((l) => l.startsWith("·"))) return <ul>{lines.map((l) => <li key={l}>{l.replace(/^·\s*/, "")}</li>)}</ul>;
  return <p>{t}</p>;
}

export default async function QnaItem({ params }: { params: Promise<{ id: string }> }) {
  const x = QNA_BY_ID[(await params).id];
  if (!x) notFound();
  const path = qnaPath(x.id);
  const top = path[0];
  const siblings = (path.length ? nodeItems(path[path.length - 1]!) : []).filter((id) => id !== x.id);
  const related = (x.related ?? []).filter((id) => !siblings.includes(id));
  const crumbs = [{ name: "질의응답", href: "/qna" }, ...path.map((n, i) => ({ name: n.title, href: i === 0 ? `/qna#${n.id}` : `/qna#${top!.id}-${n.id}` }))];
  const ld = [
    { "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "ko-KR", dateModified: x.updated,
      mainEntity: [{ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: answerText(x) } }] },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "홈", item: abs("/") },
      ...crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 2, name: c.name, item: abs(c.href) })),
      { "@type": "ListItem", position: crumbs.length + 2, name: x.q },
    ] },
  ];
  const list = (ids: string[]) => (
    <ul className="qna-list compact">
      {ids.map((id) => { const y = QNA_BY_ID[id]!; return (
        <li key={id}><Link href={`/qna/${id}`}><span className={`pill v-${y.verdict}`}>{VERDICT_LABEL[y.verdict]}</span><strong>{y.q}</strong></Link></li>
      ); })}
    </ul>
  );
  return (
    <main className="wrap qna qna-item">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <nav className="crumbs small" aria-label="위치">
        {crumbs.map((c, i) => <span key={c.href}>{i > 0 && " › "}<Link href={c.href}>{c.name}</Link></span>)}
      </nav>
      <article className="card">
        <h1>{x.q}</h1>
        <p className="qna-lead"><span className={`pill v-${x.verdict}`}>{VERDICT_LABEL[x.verdict]}</span> {x.short}</p>
        {x.body.map((t) => <Para key={t} t={t} />)}
        <h2>근거</h2>
        <ul className="qna-src">
          {x.sources.map((s) => (
            <li key={s.label}>
              <span className="tag">{s.kind}</span>{" "}
              {s.url ? <a href={s.url} target="_blank" rel="noopener nofollow">{s.label}</a> : s.label}
              {s.date && <span className="muted"> · {s.date.replaceAll("-", ".")}</span>}
            </li>
          ))}
        </ul>
        <p className="small muted">참고용 정리이며, 최종 판단은 관할 시·군·구청이 합니다. 정리 {x.updated.replaceAll("-", ".")}</p>
      </article>
      <section className="card qna-cta">
        <p><strong>우리 집도 해당하는지 확인해 보세요.</strong></p>
        <Link className="btn" href="/check">1분 자가진단</Link>
      </section>
      {siblings.length > 0 && <section><h2 className="qna-h">같은 분류의 질문</h2>{list(siblings)}</section>}
      {related.length > 0 && <section><h2 className="qna-h">함께 보면 좋은 질문</h2>{list(related)}</section>}
      <p><Link href="/qna">← 질의응답 전체 보기</Link></p>
    </main>
  );
}
