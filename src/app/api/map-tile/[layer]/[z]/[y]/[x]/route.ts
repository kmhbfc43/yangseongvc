/**
 * VWorld 배경지도 타일 프록시. 인증키를 브라우저에 보내지 않고, 도메인이 바뀌어도(vercel.app → 특조법.kr)
 * VWorld 키 등록을 다시 하지 않아도 되도록 서버에서 받아 옵니다. 같은 타일은 Vercel CDN이 캐시합니다.
 * 형식: /api/map-tile/{base|sat|hybrid}/{z}/{y}/{x}
 */
const LAYERS = { base: ["Base", "png"], sat: ["Satellite", "jpeg"], hybrid: ["Hybrid", "png"] } as const;

export async function GET(_req: Request, { params }: { params: Promise<{ layer: string; z: string; y: string; x: string }> }) {
  const p = await params;
  const layer = LAYERS[p.layer as keyof typeof LAYERS];
  const [z, y, x] = [p.z, p.y, p.x].map((v) => (/^\d{1,7}$/.test(v) ? Number(v) : NaN));
  const key = process.env.VWORLD_API_KEY;
  if (!layer || !Number.isFinite(z) || !Number.isFinite(y) || !Number.isFinite(x) || z! < 6 || z! > 19 || !key) {
    return new Response(null, { status: 404 });
  }
  const url = `https://api.vworld.kr/req/wmts/1.0.0/${encodeURIComponent(key)}/${layer[0]}/${z}/${y}/${x}.${layer[1]}`;
  const domain = process.env.VWORLD_DOMAIN;
  try {
    const res = await fetch(url, { headers: domain ? { Referer: `https://${domain.replace(/^https?:\/\//, "")}/` } : {}, signal: AbortSignal.timeout(6000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
    return new Response(res.body, {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800, s-maxage=2592000, immutable" },
    });
  } catch {
    return new Response(null, { status: 504, headers: { "Cache-Control": "no-store" } });
  }
}
