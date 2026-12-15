import { cookies } from "next/headers";

/**
 * 비로그인 민원인의 사건 조회 토큰. httpOnly 쿠키라 페이지 스크립트가 읽을 수 없고,
 * 서버만 토큰을 DB 함수(get_cases_by_tokens 등)에 넘깁니다. DB에는 토큰의 SHA-256만 저장.
 */
export const CITIZEN_COOKIE = "yc_cases";
const MAX_CASES = 20;
const MAX_AGE = 60 * 60 * 24 * 365; // 1년 (신고기간 18개월 중 진행 조회용)

export interface CaseToken { id: string; no: string; t: string }

export async function readCaseTokens(): Promise<CaseToken[]> {
  const raw = (await cookies()).get(CITIZEN_COOKIE)?.value;
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((x): x is CaseToken => !!x && typeof x.id === "string" && typeof x.t === "string" && /^[0-9a-f]{64}$/.test(x.t))
      .slice(0, MAX_CASES);
  } catch {
    return [];
  }
}

export async function addCaseToken(token: CaseToken) {
  const list = [token, ...(await readCaseTokens()).filter((x) => x.id !== token.id)].slice(0, MAX_CASES);
  (await cookies()).set(CITIZEN_COOKIE, JSON.stringify(list), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function tokenFor(caseId: string): Promise<string | null> {
  return (await readCaseTokens()).find((x) => x.id === caseId)?.t ?? null;
}
