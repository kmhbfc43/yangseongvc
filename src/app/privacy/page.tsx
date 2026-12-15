import Link from "next/link";
import { SITE } from "@/site";
import { CONSENT_VERSION, THIRD_PARTY_CONSENT } from "@/consent";

export const metadata = { title: "개인정보처리방침 · 위반건축물 양성화 자가진단", alternates: { canonical: "/privacy" } };

const TBD = "등록 예정";

export default function PrivacyPage() {
  const op = SITE.operator;
  const who = op.officeName || "서비스 운영자";
  return (
    <main className="wrap legal">
      <header className="site"><h1>개인정보처리방침</h1><p>시행일 2026년 12월 17일</p></header>
      <section className="card">
        <p>{who}(이하 &ldquo;운영자&rdquo;)는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고 관련 고충을 신속하게 처리하기 위해 다음과 같이 개인정보처리방침을 둡니다.</p>

        <h3>1. 처리 목적</h3>
        <ul>
          <li>특정건축물 양성화 상담 접수와 담당 건축사사무소(운영 사무소 또는 참여 사무소) 배정</li>
          <li>용역계약 체결, 신고 대행 진행 상황 안내(전화·문자메시지), 민원 처리. 별도 동의 없이 광고성 문자는 보내지 않습니다.</li>
          <li>참여 건축사사무소 가입, 자격 확인, 배정 관리</li>
        </ul>

        <h3>2. 처리하는 개인정보 항목</h3>
        <ul>
          <li>상담 신청인(소유자): 성명, 휴대전화 번호, 건물 주소, 자가진단에 입력한 건물 정보, 남긴 메모</li>
          <li>건축사사무소 회원: 이메일, 이름, 사무소명, 대표자, 건축사 자격번호, 사무소 신고번호, 주소, 전화번호, 수임 지역, 사무소 소개, 자격 서류 사본(건축사 자격등록증, 개설신고확인증 등)</li>
          <li>자동 수집: 접수 조회용 쿠키(무작위 값), 서비스 이용 기록과 접속 기록(보안 목적)</li>
        </ul>

        <h3>3. 보유 기간</h3>
        <p>상담이 끝나거나 신고 대행이 완료된 날부터 3년간 보관한 뒤 파기합니다. 다른 법령에서 보존 기간을 정한 경우에는 그 기간 동안 보관합니다. 상담을 철회한 경우에도 분쟁 대응을 위해 같은 기간 보관합니다. 건축사사무소 회원 정보와 자격 서류는 참여를 끝낸 날부터 3년간 보관한 뒤 파기합니다.</p>

        <h3>4. 제3자 제공</h3>
        <table className="t">
          <thead><tr><th>받는 곳</th><th>목적</th><th>항목</th><th>보유 기간</th></tr></thead>
          <tbody>
            <tr><td>{THIRD_PARTY_CONSENT.recipient} (<Link href="/offices">목록</Link>)</td><td>{THIRD_PARTY_CONSENT.purpose}</td><td>{THIRD_PARTY_CONSENT.items}</td><td>{THIRD_PARTY_CONSENT.retention}</td></tr>
          </tbody>
        </table>
        <p>정보는 배정된 한 곳에만 제공됩니다. 배정 전에는 어느 사무소에도 정확한 주소와 연락처가 보이지 않으며, 배정이 바뀌면 이전 사무소는 더 이상 볼 수 없습니다. 담당 사무소 이름은 「내 접수」에서 확인할 수 있습니다. 신청 때 수집·이용 동의와 별도로 동의를 받으며(동의 문구 버전 {CONSENT_VERSION}), 동의하지 않을 수 있으나 그 경우 온라인 상담 신청을 할 수 없습니다.</p>

        <h3>5. 처리 위탁</h3>
        <table className="t">
          <thead><tr><th>수탁자</th><th>위탁 업무</th><th>처리 위치</th></tr></thead>
          <tbody>
            <tr><td>Supabase, Inc.</td><td>데이터베이스·파일 보관, 로그인 처리</td><td>대한민국(서울) 데이터센터</td></tr>
            <tr><td>Vercel, Inc.</td><td>웹사이트 운영(서버 실행)</td><td>대한민국(서울) 서버 리전</td></tr>
          </tbody>
        </table>

        <h3>6. 파기 절차와 방법</h3>
        <p>보유 기간이 지나거나 처리 목적을 달성하면 지체 없이 파기합니다. 전자 파일은 복구할 수 없는 방법으로 삭제하고, 종이 문서는 분쇄합니다.</p>

        <h3>7. 이용자의 권리</h3>
        <p>이용자는 언제든 자신의 개인정보 열람, 정정, 삭제, 처리 정지를 요구할 수 있습니다. 아래 개인정보 보호책임자에게 요청하면 지체 없이 처리합니다.</p>

        <h3>8. 안전성 확보 조치</h3>
        <ul>
          <li>모든 통신을 암호화(HTTPS)합니다.</li>
          <li>데이터베이스에서 사건마다 열람 권한을 나눠, 담당 건축사사무소와 관리자만 연락처를 볼 수 있게 합니다.</li>
          <li>로그인 없이 접수한 경우 조회용 값은 원문이 아닌 암호화된 값(해시)만 저장합니다.</li>
        </ul>

        <h3>9. 쿠키</h3>
        <p>로그인 없이 상담을 신청하면 「내 접수」에서 진행 상황을 볼 수 있도록 무작위 조회값을 쿠키(yc_cases, 1년)에 저장합니다. 브라우저 설정에서 쿠키를 지울 수 있으며, 지우면 그 브라우저에서 접수 내역이 보이지 않습니다. 신청 자체는 유지됩니다.</p>

        <h3>10. 개인정보 보호책임자</h3>
        <ul>
          <li>책임자: {op.privacyOfficer || TBD}</li>
          <li>연락처: {[op.phone, op.email].filter(Boolean).join(" / ") || TBD}</li>
        </ul>
        <p>개인정보 침해에 대한 신고나 상담은 개인정보침해신고센터(국번 없이 118), 개인정보분쟁조정위원회(1833-6972)에 할 수 있습니다.</p>
      </section>
    </main>
  );
}
