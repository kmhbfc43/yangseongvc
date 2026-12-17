"use client";
import { useEffect, useRef, useState } from "react";

export interface LedgerProps {
  /** 집합(빌라)이면 집합건축물대장 */
  kind?: "general" | "collective";
  address: string;
  use: string;
  area: string;
  violation: string;
  /** true: 화면에 보일 때 도장 애니메이션 (결과 화면). false: 바로 재생 (홈) */
  lazy?: boolean;
  label: string;
}

/** 건축물대장 그림: 「위반건축물」 표시에 줄이 그어지고 「사용승인」 도장이 찍힘. 실제 대장이 아닌 예시 그림. */
export default function Ledger({ kind = "general", address, use, area, violation, lazy, label }: LedgerProps) {
  const ref = useRef<HTMLElement>(null);
  const [play, setPlay] = useState(!lazy);
  useEffect(() => {
    if (!lazy || play || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") { setPlay(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setPlay(true); io.disconnect(); } }, { threshold: 0.6 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [lazy, play]);
  return (
    <figure ref={ref} className={`ledger${lazy ? " lazy" : ""}${play ? " play" : ""}`} aria-label={label} style={{ margin: 0 }}>
      <div className="lh"><b>{kind === "collective" ? "집합건축물대장" : "일반건축물대장"}</b><span className="mark">위반건축물</span></div>
      <table>
        <tbody>
          <tr><td>대지위치</td><td>{address}</td></tr>
          <tr><td>주용도</td><td>{use}</td></tr>
          <tr><td>{kind === "collective" ? "전용면적" : "연면적"}</td><td>{area}</td></tr>
          <tr><td>위반내용</td><td>{violation}</td></tr>
          <tr><td>변동사항</td><td><span className="chg">특정건축물 사용승인</span>&nbsp;</td></tr>
        </tbody>
      </table>
      <div className="stamp" aria-hidden>사용승인<small>특별조치법</small></div>
    </figure>
  );
}

/** 결과 화면용: 제목·설명과 함께 */
export function LedgerAfter(p: Omit<LedgerProps, "lazy" | "label">) {
  return (
    <section className="card ledger-card">
      <h2>신고를 마치면 우리 건물 대장이 이렇게 바뀝니다</h2>
      <Ledger {...p} lazy label="우리 건물 건축물대장의 위반건축물 표시가 사용승인으로 바뀌는 예시 그림" />
      <p className="small muted" style={{ margin: "12px 0 0" }}>입력하신 내용으로 그린 예시 그림이며 실제 건축물대장이 아닙니다. 사용승인을 받으면 대장의 위반건축물 표시가 지워집니다.</p>
    </section>
  );
}

/** 짧은 위반 이름 (대장 그림용) */
export const SHORT_VIOLATION: Record<string, string> = {
  rooftop: "옥상 무단 증축", balcony: "발코니 무단 확장", piloti: "필로티 무단 막음", whole_building: "무단 신축",
  split_units: "무단 세대 분할", ngs_housing: "근린생활시설→주택 용도 변경",
};
