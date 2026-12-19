"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { QNA, searchQna, VERDICT_LABEL } from "@/content/qna";

/** 질의응답 안 검색. 주소 ?q= 와 맞춰 두어 검색 결과를 링크로 나눌 수 있음 */
export function QnaSearch({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("q");
    if (v) setQ(v);
  }, []);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (q.trim()) u.searchParams.set("q", q.trim()); else u.searchParams.delete("q");
    window.history.replaceState(null, "", u.toString());
  }, [q]);
  const hits = searchQna(q);
  return (
    <>
      <form className="qna-search" role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="qna-q" className="sr-only">질문 검색</label>
        <input id="qna-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 옥탑, 맹지, 주차장, 모아타운" autoComplete="off" />
        <span className="small muted">{q.trim() ? `${hits.length}개 찾음` : `질문 ${QNA.length}개`}</span>
      </form>
      {q.trim() ? (
        hits.length ? (
          <ul className="qna-list">
            {hits.map((x) => (
              <li key={x.id}><Link href={`/qna/${x.id}`}>
                <span className={`pill v-${x.verdict}`}>{VERDICT_LABEL[x.verdict]}</span>
                <strong>{x.q}</strong><span className="qna-short">{x.short}</span>
              </Link></li>
            ))}
          </ul>
        ) : (
          <p className="note">「{q.trim()}」에 맞는 질문이 아직 없습니다. 다른 낱말로 찾아보거나, 아래 분류에서 골라 보세요.
            <button type="button" className="btn link small" onClick={() => setQ("")}>분류 보기</button></p>
        )
      ) : children}
    </>
  );
}
