import Link from "next/link";

export const metadata = { title: "페이지를 찾을 수 없습니다", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="quiz" style={{ textAlign: "left" }}>
      <h1>페이지를 찾을 수 없습니다</h1>
      <p className="help">주소가 바뀌었거나 없는 페이지입니다. 아래에서 원하는 곳으로 이동해 주세요.</p>
      <div className="nav" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
        <Link className="btn" href="/check">1분 자가진단</Link>
        <Link className="btn line" href="/">처음 화면</Link>
        <Link className="btn line" href="/my">내 접수</Link>
      </div>
    </main>
  );
}
