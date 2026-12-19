import Link from "next/link";
import { SITE } from "@/site";

export default function Footer() {
  const op = SITE.operator;
  return (
    <footer className="site-foot no-print">
      <div className="pub">
        <div className="links">
          <Link href="/check">1분 자가진단</Link>
          <Link href="/diagnosis">정밀진단</Link>
          <Link href="/calc">자세히 계산하기</Link>
          <Link href="/guide">한눈에 보기</Link>
          <Link href="/qna">질의응답</Link>
          <Link href="/my">내 접수</Link>
          <Link href="/partner">건축사사무소 참여</Link>
          <Link href="/offices">참여 사무소 목록</Link>
          <Link href="/privacy"><strong>개인정보처리방침</strong></Link>
          <Link href="/terms">이용약관</Link>
        </div>
        {op.officeName && (
          <p>
            {[op.officeName, op.architectName && `대표 건축사 ${op.architectName}`, op.licenseNo && `건축사 등록번호 ${op.licenseNo}`, op.adminAgentNo && `${op.adminAgentOffice || "행정사"} 업무신고 ${op.adminAgentNo}`, op.bizRegNo && `사업자등록번호 ${op.bizRegNo}`, op.address, op.phone && `전화 ${op.phone}`, op.email]
              .filter(Boolean).join(" | ")}
          </p>
        )}
        <p>자가진단 결과는 참고용이며 법적 효력이 없습니다. 최종 판단과 금액은 건축사 현장조사와 관할 시·군·구청 심의로 정해집니다.</p>
        <p>자료: 행정안전부 도로명주소, 국토교통부 건축HUB 건축물대장, 국토교통부 VWorld 토지정보</p>
      </div>
    </footer>
  );
}
