"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { Map as LMap, TileLayer } from "leaflet";

type Shape = { rings: [number, number][][]; center: [number, number]; jibun: string | null };
type Layer = "base" | "sat";

/**
 * 주소로 고른 필지를 VWorld 지도(일반·위성)에 표시하고 경계를 그립니다.
 * 타일과 경계는 우리 서버(/api/map-tile, /api/parcel)를 거쳐 받아 와 인증키가 브라우저에 노출되지 않습니다.
 */
export default function ParcelMap({ pnu, address, height = 240, initialLayer = "sat" }: { pnu: string; address?: string; height?: number; initialLayer?: Layer }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const tiles = useRef<{ base?: TileLayer; sat?: TileLayer; hybrid?: TileLayer }>({});
  const [layer, setLayer] = useState<Layer>(initialLayer);
  const [state, setState] = useState<"loading" | "ok" | "none" | "error">("loading");
  const [center, setCenter] = useState<[number, number] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        const res = await fetch(`/api/parcel/${pnu}`);
        const json = (await res.json()) as { ok: boolean; data?: Shape | null };
        if (cancelled) return;
        if (!json.ok) { setState("error"); return; }
        if (!json.data) { setState("none"); return; }
        const shape = json.data;
        const L = (await import("leaflet")).default;
        if (cancelled || !box.current) return;
        map.current?.remove();
        const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, minZoom: 7, maxZoom: 19 });
        const mk = (l: string) => L.tileLayer(`/api/map-tile/${l}/{z}/{y}/{x}`, { maxZoom: 19, minZoom: 7, attribution: "© VWorld 국토교통부" });
        tiles.current = { base: mk("base"), sat: mk("sat"), hybrid: mk("hybrid") };
        const poly = L.polygon(shape.rings, { color: "#f4ce4b", weight: 3, fillColor: "#f4ce4b", fillOpacity: 0.18 }).addTo(m);
        m.fitBounds(poly.getBounds(), { maxZoom: 18, padding: [36, 36] });
        map.current = m;
        setCenter(shape.center);
        setState("ok");
      } catch { if (!cancelled) setState("error"); }
    })();
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, [pnu]);

  // 일반 지도 ↔ 위성(+지명) 전환
  useEffect(() => {
    const m = map.current, t = tiles.current;
    if (!m || state !== "ok" || !t.base || !t.sat || !t.hybrid) return;
    [t.base, t.sat, t.hybrid].forEach((x) => m.removeLayer(x));
    if (layer === "base") t.base.addTo(m); else { t.sat.addTo(m); t.hybrid.addTo(m); }
  }, [layer, state]);

  const q = encodeURIComponent(address ?? "");
  return (
    <div className="pmap">
      <div ref={box} className="pmap-box" style={{ height }} aria-label="필지 위치 지도" />
      {state !== "ok" && (
        <div className="pmap-cover" style={{ height }}>
          {state === "loading" ? "지도를 불러오는 중…" : state === "none" ? "이 지번의 경계를 지도에서 찾지 못했습니다." : "지도를 불러오지 못했습니다."}
        </div>
      )}
      <div className="pmap-bar">
        <div className="seg" role="group" aria-label="지도 종류">
          <button type="button" aria-pressed={layer === "sat"} onClick={() => setLayer("sat")}>위성</button>
          <button type="button" aria-pressed={layer === "base"} onClick={() => setLayer("base")}>지도</button>
        </div>
        <span className="links">
          {center && <a href={`https://map.kakao.com/link/roadview/${center[0].toFixed(6)},${center[1].toFixed(6)}`} target="_blank" rel="noopener noreferrer">로드뷰</a>}
          {address && <a href={`https://map.naver.com/p/search/${q}`} target="_blank" rel="noopener noreferrer">네이버 지도</a>}
        </span>
      </div>
    </div>
  );
}
