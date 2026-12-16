/**
 * 검색어 정리. 도로명주소 API는 특수문자(%, =, <, > 등)와 SQL 예약어가 들어가면 오류를 내거나 응답하지 않으므로 미리 지웁니다.
 * 자음·모음만 있는 입력(ㅇㅇㅇ)도 지웁니다 — 그대로 보내면 엉뚱한 주소가 나옵니다.
 * 남는 게 없으면 빈 문자열.
 */
export function cleanAddressQuery(raw: string): string {
  let q = raw.normalize("NFC").replace(/[\u3131-\u318E]/g, " ");
  q = q.replace(/[^\p{L}\p{N}\s\-,.()]/gu, " ");
  q = q.replace(/\b(OR|AND|SELECT|INSERT|DELETE|UPDATE|CREATE|DROP|EXEC|UNION|FETCH|DECLARE|TRUNCATE|SCRIPT|ALERT|JAVASCRIPT)\b/gi, " ");
  q = q.replace(/\s+/g, " ").trim().slice(0, 80);
  const meaningful = (q.match(/[가-힣0-9]/g) ?? []).length;
  return meaningful >= 2 && /[가-힣]/.test(q) ? q : "";
}
