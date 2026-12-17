import Diagnosis from "./Diagnosis";
import { pageMeta } from "@/seo";

export const metadata = pageMeta(
  "/diagnosis",
  "정밀진단 — 건축사 현장조사처럼 자세히",
  "위반 부분을 하나씩 넣고, 이행강제금 납부 이력과 대지·도로 조건까지 반영해 특정건축물 양성화 대상 여부와 과태료·취득세를 자세히 계산합니다.",
);

export default function DiagnosisPage() {
  return <main><Diagnosis /></main>;
}
