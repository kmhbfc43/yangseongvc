import { NextResponse } from "next/server";
import { fetchParcelShape } from "@/integrations/vworld";
import { integrationEnv } from "@/server/config";
import { fail } from "@/server/http";
import { enforce } from "@/server/rateLimit";

/** 필지 경계 (지도에 그릴 선). 지적도는 자주 바뀌지 않으므로 CDN에 하루 캐시 */
export async function GET(req: Request, { params }: { params: Promise<{ pnu: string }> }) {
  try {
    const { pnu } = await params;
    if (!/^\d{19}$/.test(pnu)) return NextResponse.json({ ok: false, error: "bad_request", message: "필지 번호 형식이 올바르지 않습니다." }, { status: 400 });
    enforce(req, "parcel-shape", 120);
    const env = integrationEnv();
    const shape = await fetchParcelShape(pnu, env.VWORLD_API_KEY, env.VWORLD_DOMAIN, { timeoutMs: 6000, retries: 1 });
    return NextResponse.json({ ok: true, data: shape }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch (e) { return fail(e); }
}
