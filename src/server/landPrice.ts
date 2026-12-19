/**
 * 개별공시지가로 위치지수를 정하기 위한 서버 조회.
 * 현장조사를 저장할 때 공시지가 칸이 비어 있으면 사건 필지(PNU)의 공시지가를 불러와 채웁니다.
 * 조회가 안 되면(브이월드 점검 등) null — 저장은 막지 않고 위치지수 1.00 경고가 그대로 남습니다.
 */
import { fetchLandPrice } from "@/integrations/vworld";
import type { IntegrationEnv } from "./config";

export interface LandPrice { pricePerSqm: number; year: number }
type Fetch = (pnu: string, year: number) => Promise<{ year: number | null; pricePerSqm: number | null }[]>;

/**
 * 기준일 연도의 공시지가, 없으면 전년도 (개별공시지가는 매년 5월 말 공시되므로
 * 1~5월 기준일이면 보통 전년도 값이 최신).
 */
export async function landPriceFor(pnu: string, asOfDate: string | null, env: IntegrationEnv, fetch?: Fetch): Promise<LandPrice | null> {
  if (!/^\d{19}$/.test(pnu)) return null;
  const f: Fetch = fetch ?? ((p, y) => fetchLandPrice(p, y, env.VWORLD_API_KEY, env.VWORLD_DOMAIN, { timeoutMs: 6000 }));
  const y0 = Number((asOfDate ?? new Date().toISOString()).slice(0, 4));
  for (const y of [y0, y0 - 1]) {
    try {
      const rows = (await f(pnu, y)).filter((r) => r.pricePerSqm != null && r.pricePerSqm > 0);
      const r = rows.sort((a, b) => (b.year ?? 0) - (a.year ?? 0))[0];
      if (r) return { pricePerSqm: r.pricePerSqm!, year: r.year ?? y };
    } catch {
      return null;
    }
  }
  return null;
}
