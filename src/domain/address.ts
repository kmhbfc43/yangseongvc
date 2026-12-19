/**
 * 대지위치 표기: 「도로명주소 (지번주소)」에서 괄호 안이 도로명과 겹치는 부분을 뺀다.
 *   서울특별시 마포구 연남로5길 24 (지번 서울특별시 마포구 연남동 504-42 한일하이츠빌라)
 *   → 서울특별시 마포구 연남로5길 24 (연남동 504-42)
 *   인천광역시 강화군 강화읍 강화대로 1 (지번 인천광역시 강화군 강화읍 관청리 123)
 *   → 인천광역시 강화군 강화읍 강화대로 1 (관청리 123)
 * 앞에서부터 도로명주소와 같은 낱말(시도·시군구·읍면)을 지우고, 번지 뒤 건물명과 "지번" 표시도 뺀다.
 * (2026-12-19 대표 건축사 요청: 괄호 안 중복 기재로 길어짐)
 */
const LOT = /^(산\s?)?\d+(-\d+)?(번지)?$/;

export function siteAddress(road: string, jibun: string): string {
  const r = road.trim();
  const j = jibun.trim().replace(/^지번\s*/, "");
  if (!r) return j;
  if (!j) return r;
  const rt = r.split(/\s+/);
  let jt = j.split(/\s+/);
  let k = 0;
  while (k < jt.length && k < rt.length && jt[k] === rt[k]) k++;
  jt = jt.slice(k);
  // 번지까지만 (뒤의 건물명 제외). "산 12-3"처럼 띄어 쓴 산 번지도 처리
  const lot = jt.findIndex((t, i) => LOT.test(t) || (t === "산" && LOT.test(jt[i + 1] ?? "")));
  if (lot >= 0) jt = jt.slice(0, lot + (jt[lot] === "산" ? 2 : 1));
  const rest = jt.join(" ");
  return rest ? `${r} (${rest})` : r;
}

/** 이미 저장된 「도로명 (지번 …)」 문자열을 줄인다. 형식이 다르면 그대로 둔다. */
export function compactSiteAddress(s: string | null | undefined): string {
  if (!s) return "";
  const m = s.match(/^(.*?)\s*\(지번\s+(.+)\)\s*$/);
  return m ? siteAddress(m[1]!, m[2]!) : s;
}
