/**
 * 주소로 신고받는 기관과 건축위원회를 정함.
 * - 일반구(부천시 원미구 등): 신고는 구청장, 심의는 시 건축위원회
 * - 자치구(특별시·광역시의 구): 신고·심의 모두 구
 * - 군: 군수 · 군 건축위원회 / 구 없는 시: 시장 · 시 건축위원회
 */
export interface Agency {
  /** 「○○구청장 귀하」의 ○○구청장 */
  head: string;
  /** 「[○○시 건축위원회 위원]」의 ○○시 */
  committee: string;
  /** 안내 문구용 기관 이름 (○○구청) */
  office: string;
}

export function agencyFor(address: string | null | undefined): Agency | null {
  const t = (address ?? "").trim().split(/\s+/).filter(Boolean);
  const first = t[0];
  if (!first) return null;
  const metro = /(특별시|광역시)$/.test(first);
  if (/특별자치시$/.test(first)) return { head: `${first}장`, committee: first, office: `${first}청` };
  const rest = /(도|특별시|광역시)$/.test(first) ? t.slice(1) : t;
  const si = rest.find((x) => /시$/.test(x));
  const gun = rest.find((x) => /군$/.test(x));
  const gu = rest.find((x) => /구$/.test(x));
  if (metro && gu) return { head: `${gu}청장`, committee: gu, office: `${gu}청` };
  if (metro && gun) return { head: `${gun}수`, committee: gun, office: `${gun}청` };
  if (gun) return { head: `${gun}수`, committee: gun, office: `${gun}청` };
  if (si && gu) return { head: `${gu}청장`, committee: si, office: `${gu}청` };
  if (si) return { head: `${si}장`, committee: si, office: `${si}청` };
  return null;
}
