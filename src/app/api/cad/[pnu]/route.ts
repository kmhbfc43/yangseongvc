import { NextResponse } from "next/server";
import { autoCrs, CRS, parcelsToDxf, parcelsToGeoJson, type CadCrs, type CadParcel } from "@/domain/cad";
import { fetchParcelShape, fetchParcelsInBox } from "@/integrations/vworld";
import { integrationEnv } from "@/server/config";
import { fail } from "@/server/http";
import { enforce } from "@/server/rateLimit";

const RADII = [0, 30, 60, 100];

/**
 * 지적도 내려받기: /api/cad/{PNU}?format=dxf|geojson&radius=0|30|60|100&crs=auto|5185|5186|5187|5188|5179
 * 공공데이터(연속지적도)만 쓰고 개인정보는 없음. 같은 요청은 CDN에 하루 캐시.
 */
export async function GET(req: Request, { params }: { params: Promise<{ pnu: string }> }) {
  try {
    const { pnu } = await params;
    if (!/^\d{19}$/.test(pnu)) return NextResponse.json({ ok: false, error: "bad_request", message: "필지 번호 형식이 올바르지 않습니다." }, { status: 400 });
    enforce(req, "cad", 30);
    const u = new URL(req.url);
    const format = u.searchParams.get("format") === "geojson" ? "geojson" : "dxf";
    const radius = RADII.includes(Number(u.searchParams.get("radius"))) ? Number(u.searchParams.get("radius")) : 30;
    const env = integrationEnv();
    const opts = { timeoutMs: 8000, retries: 1 };
    const site = await fetchParcelShape(pnu, env.VWORLD_API_KEY, env.VWORLD_DOMAIN, opts);
    if (!site) return NextResponse.json({ ok: false, error: "no_data", message: "이 지번의 지적도 경계를 찾지 못했습니다." }, { status: 404 });
    const crsParam = Number(u.searchParams.get("crs"));
    const crs: CadCrs = crsParam in CRS ? (crsParam as CadCrs) : autoCrs(site.center[1]);

    let parcels: CadParcel[] = [{ pnu, jibun: site.jibun, rings: site.rings }];
    if (radius > 0) {
      const pts = site.rings.flat();
      const lat = site.center[0];
      const dLat = radius / 111_320, dLng = radius / (111_320 * Math.cos((lat * Math.PI) / 180));
      const box: [number, number, number, number] = [
        Math.min(...pts.map((p) => p[1])) - dLng, Math.min(...pts.map((p) => p[0])) - dLat,
        Math.max(...pts.map((p) => p[1])) + dLng, Math.max(...pts.map((p) => p[0])) + dLat,
      ];
      const near = await fetchParcelsInBox(box, env.VWORLD_API_KEY, env.VWORLD_DOMAIN, opts);
      parcels = [parcels[0]!, ...near.filter((p) => p.pnu !== pnu)];
    }

    const jibun = (site.jibun ?? pnu).replace(/[\\/:*?"<>|\s]/g, "");
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
    const headers = (name: string, type: string) => ({
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="cadastral-${pnu}.${name.split(".").pop()}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    });
    if (format === "geojson") {
      return new NextResponse(JSON.stringify(parcelsToGeoJson(parcels, pnu)), { headers: headers(`지적도_${jibun}.geojson`, "application/geo+json") });
    }
    const { dxf } = parcelsToDxf(parcels, { crs, targetPnu: pnu, title: `지적도 ${site.jibun ?? pnu} (PNU ${pnu})`, date });
    return new NextResponse(dxf, { headers: headers(`지적도_${jibun}_EPSG${crs}.dxf`, "application/dxf") });
  } catch (e) { return fail(e); }
}
