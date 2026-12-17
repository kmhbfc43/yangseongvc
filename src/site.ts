/**
 * 운영자 정보. 비어 있는 항목은 화면에 나오지 않습니다 (개인정보처리방침에는 '등록 예정'으로 표시).
 * 대표 건축사에게 받은 값으로 채우세요.
 */
export const SITE = {
  name: "양성화 자가진단",
  /** 신고 기간 (특정건축물 정리에 관한 특별조치법) */
  filingStart: "2026-12-17",
  filingEnd: "2028-06-16",
  operator: {
    officeName: "" as string,           // 예: ○○건축사사무소
    architectName: "" as string,        // 대표 건축사 성명
    licenseNo: "" as string,            // 건축사 자격번호
    adminAgentOffice: "" as string,     // 행정사사무소 명칭 (대표 건축사가 행정사를 겸함, 2026-12-16)
    adminAgentNo: "" as string,         // 행정사 업무신고(확인)번호
    bizRegNo: "" as string,             // 사업자등록번호
    address: "" as string,
    phone: "" as string,                // 예: 02-000-0000
    hours: "" as string,                // 예: 평일 09:00~18:00
    email: "" as string,
    privacyOfficer: "" as string,       // 개인정보 보호책임자 (성명·직위)
  },
  /**
   * 홈 「만든 사람」 칸. 비어 있으면 이름 없이 '무료 · 정부 운영 아님' 안내만 나옵니다.
   * 자격 표기는 자격증·업무신고가 끝난 것만 넣으세요 (LEGAL_REVIEW 참조).
   */
  maker: {
    name: "" as string,                 // 예: 홍길동
    headline: "" as string,             // 한 줄 소개. 예: 건축직 공무원 22년, 건축사·행정사
    body: "이 사이트는 22년 경력의 전직 건축직 공무원이 실무 경험을 바탕으로 직접 만든 무료 자가진단 도구입니다. 정부나 시·군·구청이 운영하는 사이트가 아니며, 건축사사무소를 연결하지 않습니다. 결과는 참고용이며, 최종 판단은 관할 시·군·구청이 합니다." as string, // 소개 문단. 빈 줄(\n\n)로 문단 나눔
    facts: [] as string[],              // 짧은 이력 표. 예: ["건축직 공무원 22년", "건축사", "행정사"]
  },
  /** 건축사 보수 안내 문구. 비우면 '상담 때 견적'으로 표시 */
  architectFeeNote: "" as string,
  /** 심의 부결 시 환불 원칙. 비우면 표시 안 함 */
  refundNote: "" as string,
};

export const operatorReady = () => !!(SITE.operator.officeName && SITE.operator.architectName);

/** 신고 마감까지 남은 날 (서울 기준, 마감일 당일 = 0) */
export function daysLeft(now = new Date()): number {
  const today = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now));
  const end = new Date(SITE.filingEnd);
  return Math.max(0, Math.round((end.getTime() - today.getTime()) / 86_400_000));
}
export function filingOpen(now = new Date()): boolean {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
  return today >= SITE.filingStart && today <= SITE.filingEnd;
}
