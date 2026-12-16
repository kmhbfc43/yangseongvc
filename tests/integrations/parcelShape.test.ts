import { describe, expect, it } from "vitest";
import { parcelShapeFromGeoJson } from "@/integrations/vworld";

describe("연속지적도 경계 → 지도 좌표", () => {
  it("MultiPolygon (경도, 위도) → [위도, 경도], 중심점", () => {
    const s = parcelShapeFromGeoJson({
      geometry: { type: "MultiPolygon", coordinates: [[[[126.92, 37.56], [126.921, 37.56], [126.921, 37.561], [126.92, 37.561], [126.92, 37.56]]]] },
      properties: { pnu: "1144012400103730017", jibun: "373-17대" },
    })!;
    expect(s.rings[0]![0]).toEqual([37.56, 126.92]);
    expect(s.center[0]).toBeCloseTo(37.5604, 3);
    expect(s.center[1]).toBeCloseTo(126.9204, 3);
    expect(s.jibun).toBe("373-17대");
  });
  it("Polygon도 처리, 좌표가 없거나 이상하면 null", () => {
    expect(parcelShapeFromGeoJson({ geometry: { type: "Polygon", coordinates: [[[127, 37], [127.001, 37], [127.001, 37.001]]] } })!.rings).toHaveLength(1);
    expect(parcelShapeFromGeoJson({ geometry: { type: "Point", coordinates: [127, 37] } })).toBeNull();
    expect(parcelShapeFromGeoJson(undefined)).toBeNull();
    expect(parcelShapeFromGeoJson({ geometry: { type: "Polygon", coordinates: [[[127, 37], ["x", 37]]] } })).toBeNull();
  });
});
