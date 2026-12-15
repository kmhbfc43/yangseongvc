import Link from "next/link";
import SelfCheck from "../_components/SelfCheck";

export const metadata = {
  title: "자세히 계산하기 · 위반건축물 양성화",
  description: "건축물대장을 불러와 면적·위반 항목별로 과태료와 취득세를 원 단위까지 계산합니다.",
  alternates: { canonical: "/calc" },
};

export default function CalcPage() {
  return (
    <main className="wrap">
      <header className="site">
        <h1>자세히 계산하기</h1>
        <p>주소로 건축물대장과 토지 정보를 불러와 위반 항목별로 과태료·취득세를 계산합니다. 면적을 정확히 알거나 건축사·전문가가 쓰기에 맞습니다.
          처음이라면 <Link href="/check">1분 자가진단</Link>이 더 쉽습니다.</p>
      </header>
      <SelfCheck />
    </main>
  );
}
