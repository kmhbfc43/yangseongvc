/**
 * 전화번호 정리: 띄어쓰기·점·괄호를 지우고, +82 국가번호를 0으로 바꾸고, 하이픈 형식으로 맞춥니다.
 * 형식이 맞지 않으면 null.
 */
export function normalizePhone(input: string): string | null {
  let d = input.trim().replace(/[\s().\-–]/g, "");
  if (d.startsWith("+82")) d = "0" + d.slice(3).replace(/^0/, "");
  else if (d.startsWith("0082")) d = "0" + d.slice(4).replace(/^0/, "");
  if (!/^0\d{8,10}$/.test(d)) return null;
  if (d.startsWith("02")) return d.length === 9 ? `02-${d.slice(2, 5)}-${d.slice(5)}` : `02-${d.slice(2, 6)}-${d.slice(6)}`;
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}
