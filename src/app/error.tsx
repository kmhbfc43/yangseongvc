"use client";
import Link from "next/link";
import { useEffect } from "react";

/** 예상하지 못한 오류: 영어 기본 화면 대신, 무엇을 할 수 있는지 보여 줌 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="wrap">
      <section className="nextsteps bad">
        <div className="ns-body">
          <h2>화면을 여는 중에 문제가 생겼습니다</h2>
          <div className="ns-text">
            <p>잠시 후 다시 시도해 주세요. 입력하던 자가진단은 이 창에 저장되어 있어 다시 열면 이어서 할 수 있습니다.</p>
            {error.digest && <p className="small">오류 번호 {error.digest} — 문의하실 때 알려 주시면 빨리 찾을 수 있습니다.</p>}
          </div>
          <div className="ns-actions">
            <button className="btn" onClick={reset}>다시 시도</button>
            <Link className="btn line" href="/">처음 화면</Link>
            <Link className="btn line" href="/my">내 접수</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
