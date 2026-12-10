/**
 * Regression test on a REAL building register response (public data, recorded 2026-12-10 with
 * scripts/probe-apis.ts): 서울 마포구 연남동 504-42 한일하이츠빌라 — a 연립주택, so NOT a target
 * building (특정건축물법 covers only 다세대 among 공동주택). VWorld was unreachable during
 * recording, which also exercises the partial-failure path.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Parcel } from "@/integrations/juso";
import { lookupParcel } from "@/server/lookup";
import type { FetchLike } from "@/integrations/http";

const dir = join(process.cwd(), "tests/fixtures/real/mapo-yeonnam-504-42");
const file = (n: string) => readFileSync(join(dir, `${n}.json`), "utf8");
const parcel = JSON.parse(file("parcel")) as Parcel;

const fetchRecorded: FetchLike = async (url) => {
  const map: [RegExp, string][] = [
    [/getBrTitleInfo/, "title"], [/getBrRecapTitleInfo/, "recap"], [/getBrFlrOulnInfo/, "floors"],
    [/getBrExposPubuseAreaInfo/, "exposArea"], [/getBrJijiguInfo/, "zones"],
  ];
  const hit = map.find(([re]) => re.test(url));
  if (!hit) throw new TypeError("fetch failed"); // VWorld: unreachable at recording time
  return { ok: true, status: 200, text: async () => file(hit[1]) };
};

describe("실제 건축물대장 — 마포구 연남동 504-42 (연립주택)", async () => {
  const { prefill, profile } = await lookupParcel(parcel, { DATA_GO_KR_KEY: "k", VWORLD_API_KEY: "v" }, {
    fetch: fetchRecorded, now: () => new Date("2026-12-10T20:30:00+09:00"), retries: 0,
  });

  it("연립주택은 유형을 채우지 않고 '다세대주택만 대상' 안내", () => {
    expect(prefill.eligibility.buildingType).toBeUndefined();
    expect(prefill.reviewHints.join("\n")).toMatch(/공동주택.*다세대주택만/);
  });
  it("대장 값 그대로: 연면적·대지면적·구조·사용승인일·층수", () => {
    expect(prefill.eligibility.totalFloorArea).toBe(2072.01);
    expect(prefill.forms).toMatchObject({
      siteArea: 867.8, structure: "철근콘크리트구조", useApprovalDate: "1993-01-20", floors: "지상 4층, 지하 1층", households: 12,
    });
  });
  it("새로 읽는 값: 주차대수·높이·내진설계·대장 생성일", () => {
    expect(prefill.forms).toMatchObject({ parkingSpaces: 11, height: 13, seismicDesign: false, registerDataDate: "2022-08-13" });
  });
  it("세대별 전용면적 12세대 (공용·주차장 제외)", () => {
    const units = prefill.eligibility.unitExclusiveAreas!;
    expect(units).toHaveLength(12);
    expect(units.find((u) => u.unit === "302호")?.area).toBe(128.46);
    expect(prefill.reviewHints.join("\n")).toMatch(/대장상 이미 85㎡ 초과 세대/);
  });
  it("지역지구: 일반주거지역·주차장정비지구 — 제외구역 아님", () => {
    expect(prefill.eligibility.zones).toBeUndefined();
    expect(prefill.forms.zoneText).toMatch(/주차장정비지구/);
  });
  it("VWorld 장애는 출처별 오류로 기록되고 나머지는 정상", () => {
    expect(profile.sources["hub.title"]?.status).toBe("ok");
    expect(profile.sources["hub.recap"]?.status).toBe("empty");
    expect(profile.sources["vworld.landUse"]?.status).toBe("error");
    expect(prefill.reviewHints.join("\n")).toMatch(/토지이용계획 조회 실패/);
  });
});
