import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { autoCrs, parcelsToDxf, parcelsToGeoJson, project, type CadCrs } from "@/domain/cad";

// 기준값: pyproj (PROJ) EPSG:4326 → 각 좌표계
const REF: [number, number, CadCrs, number, number][] = [
  [126.978, 37.5665, 5186, 198056.367, 551885.031], // 서울시청
  [126.92364, 37.5604, 5186, 193253.275, 551210.515], // 연남동
  [129.0756, 35.1796, 5187, 206886.273, 287022.723], // 부산
  [127.0, 38.0, 5186, 200000.0, 600000.0], // 중부원점
  [126.978, 37.5665, 5179, 953901.165, 1952032.081], // UTM-K
  [126.978, 37.5665, 5185, 374759.293, 553724.369],
];

describe("경위도 → 한국 평면직각좌표 (GRS80 TM)", () => {
  it.each(REF)("%f, %f → EPSG:%i", (lon, lat, crs, x, y) => {
    const [px, py] = project(lon, lat, crs);
    expect(Math.abs(px - x)).toBeLessThan(0.01);
    expect(Math.abs(py - y)).toBeLessThan(0.01);
  });
  it("경도로 원점 자동 선택", () => {
    expect(autoCrs(125.5)).toBe(5185);
    expect(autoCrs(126.92)).toBe(5186);
    expect(autoCrs(129.07)).toBe(5187);
    expect(autoCrs(130.9)).toBe(5188);
  });
});

describe("DXF 만들기", () => {
  const site = { pnu: "1144012400103730017", jibun: "373-17대", rings: [[[37.56041150856936, 126.92355224195985], [37.56047750945557, 126.92368033823689], [37.5603720412311, 126.923764778258], [37.56030663535668, 126.92363708891462], [37.56041150856936, 126.92355224195985]] as [number, number][]] };
  const near = { pnu: "1144012400103730018", jibun: "373-18", rings: [[[37.5605, 126.9235], [37.5606, 126.9236], [37.5605, 126.9237], [37.5605, 126.9235]] as [number, number][]] };
  it("R12 ASCII, 레이어·폐합 폴리라인·한글 지번(\\U+)", () => {
    const { dxf, targetAreaSqm } = parcelsToDxf([site, near], { crs: 5186, targetPnu: site.pnu, title: "지적도 373-17대", date: "2026-12-17" });
    expect(dxf.startsWith("0\r\nSECTION")).toBe(true);
    expect(dxf).toContain("AC1009");
    expect(dxf).toContain("CADASTRAL_SITE");
    expect(dxf.match(/\r\nPOLYLINE\r\n/g)!.length).toBe(2);
    expect(dxf).toContain("373-17\\U+B300"); // 대
    expect(/[^\x00-\x7f]/.test(dxf)).toBe(false); // 파일 전체가 ASCII
    expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
    expect(targetAreaSqm).toBeGreaterThan(100); // 연남동 373-17 약 150㎡
    expect(targetAreaSqm).toBeLessThan(200);
    writeFileSync("/tmp/test-cadastral.dxf", dxf);
  });
  it("GeoJSON은 경도·위도 순", () => {
    const g = parcelsToGeoJson([site], site.pnu);
    expect(g.features[0]!.geometry.coordinates[0]![0]![0]).toEqual([126.92355224195985, 37.56041150856936]);
    expect(g.features[0]!.properties.target).toBe(true);
  });
});
