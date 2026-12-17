import { NextSteps } from "./_components/Journey";

export const metadata = { title: "페이지를 찾을 수 없습니다", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="wrap">
      <NextSteps icon="review" title="페이지를 찾을 수 없습니다" text={<p>주소가 바뀌었거나 없는 페이지입니다. 아래에서 원하는 곳으로 가세요.</p>}
        actions={[{ label: "1분 자가진단", href: "/check", primary: true }, { label: "정밀진단", href: "/diagnosis" }, { label: "내 접수", href: "/my" }, { label: "처음 화면", href: "/" }]} />
    </main>
  );
}
