import EasyCheck from "./EasyCheck";

export const metadata = {
  title: "1분 자가진단 · 위반건축물 양성화",
  description: "주소와 몇 가지 질문으로 특정건축물 양성화 대상인지, 과태료·취득세가 대략 얼마인지 알려 드립니다.",
  alternates: { canonical: "/check" },
};

export default function CheckPage() {
  return <main><EasyCheck /></main>;
}
