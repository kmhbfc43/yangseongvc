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
  const tiles = useRef<{ base?: TileLayer; sat?: TileLayer }>({});
  const [layer, setLayer] = useState<Layer>(initialLayer);
  const [state, setState] = useState<"loading" | "ok" | "none" | "error">("loading");
  const [center, setCenter] = useState<[number, number] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        // 경계 조회와 지도 라이브러리 불러오기를 동시에
        const [json, mod] = await Promise.all([
          fetch(`/api/parcel/${pnu}`).then((r) => r.json() as Promise<{ ok: boolean; data?: Shape | null }>),
          import("leaflet"),
        ]);
        if (cancelled) return;
        if (!json.ok) { setState("error"); return; }
        if (!json.data) { setState("none"); return; }
        const shape = json.data;
        const L = mod.default;
        if (cancelled || !box.current) return;
        map.current?.remove();
        const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, minZoom: 7, maxZoom: 19 });
        // 화면 밖 타일을 적게 받아 첫 화면을 빨리 채움
        const mk = (l: string) => L.tileLayer(`/api/map-tile/${l}/{z}/{y}/{x}`, { maxZoom: 19, minZoom: 7, keepBuffer: 1, attribution: "© VWorld 국토교통부" });
        tiles.current = { base: mk("base"), sat: mk("sat") };
        const poly = L.polygon(shape.rings, { color: "#f4ce4b", weight: 3, fillColor: "#f4ce4b", fillOpacity: 0.18 }).addTo(m);
        m.fitBounds(poly.getBounds(), { maxZoom: 18, padding: [36, 36] });
        map.current = m;
        setCenter(shape.center);
        setState("ok");
      } catch { if (!cancelled) setState("error"); }
    })();
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, [pnu]);

  // 일반 지도 ↔ 위성 전환
  useEffect(() => {
    const m = map.current, t = tiles.current;
    if (!m || state !== "ok" || !t.base || !t.sat) return;
    [t.base, t.sat].forEach((x) => m.removeLayer(x));
    (layer === "base" ? t.base : t.sat).addTo(m);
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
