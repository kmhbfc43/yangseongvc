import { describe, expect, it } from "vitest";
import { registryBundle } from "@/domain";
import { findAddress, lookupParcel } from "@/server/lookup";
import { fetchApartPrice, fetchHousePrice, fetchLandRegister, ringsArea } from "@/integrations/vworld";
import { fetchHub } from "@/integrations/buildingHub";
import { toParcel } from "@/integrations/juso";
import { fakeFetch, HAPPY_ROUTES, HUB_HSPRC, VW_APART, VW_HOUSE, VW_LADFRL } from "./fixtures";

const ENV = { DATA_GO_KR_KEY: "k", JUSO_API_KEY: "j", VWORLD_API_KEY: "v", VWORLD_DOMAIN: "example.kr" };
const NOW = () => new Date("2026-12-10T10:00:00+09:00");
const PNU = "1165010200102750004";

describe("일괄 불러오기 — 새 공공자료 응답 처리", () => {
  it("토지(임야)대장: 이름이 두 번 겹친 상자 { ladfrlVOList: { ladfrlVOList: [...] } }", async () => {
    const [r] = await fetchLandRegister(PNU, "v", "d", { fetch: fakeFetch([[/ladfrlList/, VW_LADFRL]]) });
    expect(r).toEqual({ landCategory: "대", area: 298.4, registerKind: "토지대장", ownerKind: "개인", coOwners: 3, updatedAt: "2026-11-30" });
    // 소유자 이름·주소 칸은 아예 없음
    expect(Object.keys(r!)).not.toContain("ownerName");
  });
  it("토지대장 자료 없음 → 빈 목록", async () => {
    const rows = await fetchLandRegister(PNU, "v", "d", { fetch: fakeFetch([[/ladfrlList/, { ladfrlVOList: { totalCount: "0" } }]]) });
    expect(rows).toEqual([]);
  });
  it("개별주택가격 · 공동주택가격 · 건축HUB 주택가격", async () => {
    const [h] = await fetchHousePrice(PNU, 2026, "v", "d", { fetch: fakeFetch([[/getIndvdHousingPriceAttr/, VW_HOUSE]]) });
    expect(h).toMatchObject({ year: 2026, price: 812_000_000, landArea: 298.4, buildingArea: 559.42 });
    const a = await fetchApartPrice(PNU, 2025, "v", "d", { fetch: fakeFetch([[/getApartHousingPriceAttr/, VW_APART]]) });
    expect(a.map((x) => x.price)).toEqual([301_000_000, 305_000_000]);
    const parcel = toParcel({ admCd: "1165010200", isMountain: false, lotMain: 275, lotSub: 4, roadAddr: "", jibunAddr: "", zipNo: null, sidoName: "", sigunguName: "", emdName: "", bdMgtSn: null, buildingName: null, isMultiFamily: false });
    const [hp] = await fetchHub("housePrice", parcel, "k", { fetch: fakeFetch([[/getBrHsprcInfo/, HUB_HSPRC]]) });
    expect(hp).toMatchObject({ price: 300_000_000, baseDate: "2025-01-01" });
  });
  it("경계 면적: 10m 정사각형 ≈ 100㎡", () => {
    const lat = 37.47, lng = 127.03, d = 10 / 111_195, e = 10 / (111_195 * Math.cos((lat * Math.PI) / 180));
    expect(ringsArea([[[lat, lng], [lat, lng + e], [lat + d, lng + e], [lat + d, lng]]])).toBeCloseTo(100, 0);
  });
});

describe("일괄 불러오기 — 조회 범위", () => {
  const run = async (extended: boolean, calls: string[] = []) => {
    const routes = HAPPY_ROUTES(2026);
    const found = await findAddress("언남로11길 7-19", ENV, { fetch: fakeFetch(routes) });
    return lookupParcel(found[0]!.parcel, ENV, { fetch: fakeFetch(routes, calls), now: NOW, extended });
  };
  it("공개 미리보기(extended 아님)는 토지대장·주택가격·지적을 부르지 않음", async () => {
    const calls: string[] = [];
    const { profile } = await run(false, calls);
    expect(calls.some((u) => /ladfrlList|HousingPrice|getBrHsprcInfo|LP_PA_CBND/.test(u))).toBe(false);
    expect(profile.landRegister).toBeUndefined();
  });
  it("집합건축물: 공동주택가격(전년도로 대체)만, 개별주택가격은 건너뜀", async () => {
    const calls: string[] = [];
    const { profile } = await run(true, calls);
    expect(profile.sources["vworld.housePrice"]?.status).toBe("skipped");
    expect(profile.sources["vworld.apartPrice"]?.status).toBe("ok");
    expect(profile.apartPrices).toHaveLength(2);
    expect(calls.filter((u) => /getApartHousingPriceAttr/.test(u))).toHaveLength(2); // 2026 비어서 2025
    expect(profile.parcelGeo?.area).toBeCloseTo(298.3, 0);
    expect(profile.sources["vworld.landRegister"]?.status).toBe("ok");
  });
  it("다섯 묶음으로 정리, 공유 토지·저촉 표시", async () => {
    const { profile, prefill } = await run(true);
    const b = registryBundle(profile, prefill);
    expect(b.sections.map((s) => s.title)).toEqual(["건축물", "토지", "토지이용규제", "공간정보", "과세"]);
    expect(b.sections.every((s) => s.status === "ok")).toBe(true);
    const land = b.sections.find((s) => s.key === "land")!;
    expect(land.rows.find((r) => r.label === "공유인수")).toMatchObject({ value: "3명", warn: true });
    expect(land.hints.join()).toMatch(/공유 토지\(3명\)/);
    const use = b.sections.find((s) => s.key === "landUse")!;
    expect(use.rows.find((r) => r.label === "용도지역")?.value).toBe("제2종일반주거지역");
    expect(use.rows.find((r) => r.label === "지역·지구 등 (저촉)")).toMatchObject({ value: "소로2류(폭 8M~10M)", warn: true });
    expect(use.links[0]!.href).toContain(`pnu=${PNU}`);
    const tax = b.sections.find((s) => s.key === "tax")!;
    expect(tax.rows.find((r) => r.label === "개별공시지가")?.value).toBe("6,850,000원/㎡");
    expect(tax.rows.find((r) => r.label === "공동주택가격")?.value).toMatch(/^2세대 · 301,000,000원 ~ 305,000,000원/);
    const geo = b.sections.find((s) => s.key === "spatial")!;
    expect(geo.hints).toEqual([]); // 경계 면적 ≈ 대장 면적
    expect(geo.links.map((l) => l.label)).toEqual(["카카오맵", "로드뷰"]);
    // 변경 후 양성화 내역의 기준 (변경 전)
    expect(b.before).toMatchObject({ siteArea: expect.any(Number), structure: expect.any(String) });
  });
});
