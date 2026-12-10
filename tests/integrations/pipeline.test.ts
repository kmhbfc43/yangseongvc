import { describe, expect, it } from "vitest";
import { checkEligibility, prefillFromRegistry, type RegistryProfile } from "@/domain";
import { fetchHub } from "@/integrations/buildingHub";
import { SourceError } from "@/integrations/http";
import { searchAddress, toParcel } from "@/integrations/juso";
import { findAddress, lookupParcel } from "@/server/lookup";
import { ParcelSchema } from "@/server/schemas";
import {
  fakeFetch, HAPPY_ROUTES, HUB_KEY_ERROR_XML, HUB_TITLE, JUSO_BAD_KEY, JUSO_OK, VW_KEY_ERROR,
} from "./fixtures";

const ENV = { DATA_GO_KR_KEY: "k", JUSO_API_KEY: "j", VWORLD_API_KEY: "v", VWORLD_DOMAIN: "example.kr" };
const NOW = () => new Date("2026-12-10T10:00:00+09:00");

describe("주소 → 필지 코드", () => {
  it("도로명주소 검색 결과를 건축HUB·VWorld 코드로 변환", async () => {
    const [c] = await searchAddress("언남로11길 7-19", "j", { fetch: fakeFetch([[/addrLinkApi/, JUSO_OK]]) });
    const p = toParcel(c!);
    expect(p).toMatchObject({ sigunguCd: "11650", bjdongCd: "10200", platGbCd: "0", bun: "0275", ji: "0004" });
    expect(p.pnu).toBe("1165010200102750004"); // 법정동10 + 1(일반) + 0275 + 0004
    expect(ParcelSchema.safeParse(p).success).toBe(true);
  });
  it("산 지번은 platGbCd 1, PNU 11번째 자리 2", async () => {
    const mt = structuredClone(JUSO_OK);
    mt.results.juso[0]!.mtYn = "1";
    const [c] = await searchAddress("x 산1", "j", { fetch: fakeFetch([[/addrLinkApi/, mt]]) });
    const p = toParcel(c!);
    expect(p.platGbCd).toBe("1");
    expect(p.pnu.charAt(10)).toBe("2");
  });
  it("잘못된 승인키 → auth 오류", async () => {
    await expect(searchAddress("언남로", "bad", { fetch: fakeFetch([[/addrLinkApi/, JUSO_BAD_KEY]]) })).rejects.toMatchObject({ kind: "auth" });
  });
  it("키 미설정 → not_configured", async () => {
    await expect(findAddress("언남로", {})).rejects.toMatchObject({ kind: "not_configured" });
  });
  it("PNU와 지번 코드가 다르면 거부", () => {
    const p = toParcel({ admCd: "1165010200", isMountain: false, lotMain: 275, lotSub: 4, roadAddr: "", jibunAddr: "", zipNo: null, sidoName: "", sigunguName: "", emdName: "", bdMgtSn: null, buildingName: null, isMultiFamily: false });
    expect(ParcelSchema.safeParse({ ...p, bun: "0276" }).success).toBe(false);
  });
});

describe("건축HUB 응답 처리", () => {
  const parcel = toParcel({ admCd: "1165010200", isMountain: false, lotMain: 275, lotSub: 4, roadAddr: "", jibunAddr: "", zipNo: null, sidoName: "서울특별시", sigunguName: "서초구", emdName: "", bdMgtSn: null, buildingName: null, isMultiFamily: true });

  it("단건(object) 응답과 문자열 숫자를 정상 처리", async () => {
    const [t] = await fetchHub("title", parcel, "k", { fetch: fakeFetch([[/getBrTitleInfo/, HUB_TITLE]]) });
    expect(t).toMatchObject({ mainPurpose: "다세대주택", registerKind: "collective", totalFloorArea: 559.42, households: 14, useApprovalDate: "2015-11-20", siteArea: 298.4 });
  });
  it("전유공용면적 150건을 2페이지에 걸쳐 모두 수집", async () => {
    const rows = Array.from({ length: 150 }, (_, i) => ({ hoNm: `${i + 1}호`, exposPubuseGbCdNm: "전유", mainPurpsCdNm: "다세대주택", area: "40" }));
    const calls: string[] = [];
    const f = fakeFetch([[/getBrExposPubuseAreaInfo/, (u) => {
      const page = Number(/pageNo=(\d+)/.exec(u)![1]);
      return { response: { header: { resultCode: "00" }, body: { items: { item: rows.slice((page - 1) * 100, page * 100) }, totalCount: 150 } } };
    }]], calls);
    expect(await fetchHub("exposArea", parcel, "k", { fetch: f })).toHaveLength(150);
    expect(calls).toHaveLength(2);
  });
  it("인증키 미등록(XML 오류 응답) → auth", async () => {
    await expect(fetchHub("title", parcel, "k", { fetch: fakeFetch([[/getBrTitleInfo/, HUB_KEY_ERROR_XML]]) })).rejects.toBeInstanceOf(SourceError);
    await expect(fetchHub("title", parcel, "k", { fetch: fakeFetch([[/getBrTitleInfo/, HUB_KEY_ERROR_XML]]) })).rejects.toMatchObject({ kind: "auth" });
  });
  it("일일 한도 초과(22) → quota", async () => {
    const q = { response: { header: { resultCode: "22", resultMsg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR" } } };
    await expect(fetchHub("title", parcel, "k", { fetch: fakeFetch([[/getBrTitleInfo/, q]]) })).rejects.toMatchObject({ kind: "quota" });
  });
});

describe("전체 파이프라인 → 적용대상 사전 입력", () => {
  const run = async (routes = HAPPY_ROUTES(2026), env = ENV) => {
    const found = await findAddress("언남로11길 7-19", env.JUSO_API_KEY ? env : ENV, { fetch: fakeFetch(routes) });
    return lookupParcel(found[0]!.parcel, env, { fetch: fakeFetch(routes), now: NOW });
  };

  it("대장·토지 정보로 다세대 사전 입력 (출처·확인필요 표시 포함)", async () => {
    const { prefill, profile } = await run();
    expect(prefill.eligibility.buildingType).toBe("multi_unit");
    expect(prefill.eligibility.totalFloorArea).toBe(559.42);
    expect(prefill.eligibility.residentialFloorArea).toBeCloseTo(439.42, 2);
    expect(prefill.eligibility.unitExclusiveAreas).toEqual([{ unit: "402호", area: 41.2 }, { unit: "501호", area: 41.8 }]);
    expect(prefill.fields.find((f) => f.key === "unitExclusiveAreas")?.needsConfirmation).toBe(true);
    expect(prefill.completeness).toBe(1);
    expect(profile.sources["hub.exposArea"]?.status).toBe("ok");
  });

  it("제외구역: '접합'은 무시, 도시계획시설 '저촉'은 확인 요청, 도로접면 세로(불) 경고", async () => {
    const { prefill } = await run();
    expect(prefill.eligibility.zones).toBeUndefined();
    expect(prefill.reviewHints.join("\n")).not.toMatch(/개발제한구역/); // 접합(인접)은 언급조차 하지 않음
    expect(prefill.reviewHints.join("\n")).toMatch(/소로2류.*저촉/);
    expect(prefill.reviewHints.join("\n")).toMatch(/세로\(불\)/);
  });

  it("올해 공시지가가 아직 없으면 전년도 값 사용", async () => {
    const { prefill } = await run();
    expect(prefill.estimateHints).toMatchObject({ landPricePerSqm: 6_850_000, landPriceYear: 2025 });
  });

  it("서식용 값 채움 (대지면적·연면적·구조·지역지구)", async () => {
    const { prefill } = await run();
    expect(prefill.forms).toMatchObject({ siteArea: 298.4, legalFloorArea: 559.42, structure: "철근콘크리트구조", floors: "지상 5층", useApprovalDate: "2015-11-20" });
    expect(prefill.forms.zoneText).toMatch(/제2종일반주거지역/);
  });

  it("사전 입력 + 건축사 실측값으로 적용대상 판정까지 연결", async () => {
    const { prefill } = await run();
    const units = prefill.eligibility.unitExclusiveAreas!.map((u) => ({ ...u, area: u.area + 3.8 })); // 실측 위반면적 더함
    const r = checkEligibility({
      ...prefill.eligibility,
      buildingType: prefill.eligibility.buildingType!,
      totalFloorArea: prefill.eligibility.totalFloorArea! + 14.94,
      residentialFloorArea: prefill.eligibility.residentialFloorArea! + 14.94,
      unitExclusiveAreas: units,
      completedByCutoff: "yes",
      landRight: "owned",
      roadWidthM: 6,
    });
    expect(r.verdict).toBe("eligible");
  });

  it("개발제한구역 '포함' → 제외구역으로 입력되어 부적합 판정", async () => {
    const routes = HAPPY_ROUTES(2026).map(([re, v]) =>
      String(re) === String(/getLandUseAttr/)
        ? ([re, { landUses: { field: [{ prposAreaDstrcCodeNm: "개발제한구역", cnflcAtNm: "포함" }] } }] as [RegExp, object])
        : ([re, v] as [RegExp, never]),
    );
    const { prefill } = await run(routes);
    expect(prefill.eligibility.zones).toEqual([{ zone: "greenbelt" }]);
    const r = checkEligibility({ ...prefill.eligibility, buildingType: "multi_unit", totalFloorArea: 600, residentialFloorArea: 500, completedByCutoff: "yes", landRight: "owned" } as never);
    expect(r.verdict).toBe("ineligible");
  });

  it("VWorld 장애 시에도 건축물대장 결과는 반환, 실패 출처는 표시", async () => {
    const routes = HAPPY_ROUTES(2026).map(([re, v]) => (/vworld|LandUse|LandPrice|LandChar/i.test(String(re)) ? [re, VW_KEY_ERROR] : [re, v])) as never;
    const { prefill, profile } = await run(routes);
    expect(profile.sources["vworld.landUse"]?.status).toBe("error");
    expect(profile.sources["hub.title"]?.status).toBe("ok");
    expect(prefill.eligibility.buildingType).toBe("multi_unit");
    expect(prefill.reviewHints.join("\n")).toMatch(/토지이용계획 조회 실패/);
  });

  it("API 키가 하나도 없으면 오류 없이 빈 사전 입력 (모두 수동 입력)", async () => {
    const parcel = toParcel({ admCd: "1165010200", isMountain: false, lotMain: 275, lotSub: 4, roadAddr: "", jibunAddr: "x", zipNo: null, sidoName: "", sigunguName: "", emdName: "", bdMgtSn: null, buildingName: null, isMultiFamily: false });
    const { prefill, profile } = await lookupParcel(parcel, {}, { fetch: fakeFetch([]), now: NOW });
    expect(Object.values(profile.sources).every((s) => s?.status === "skipped")).toBe(true);
    expect(prefill.completeness).toBe(0);
  });
});

describe("사전 입력 규칙 (단위)", () => {
  const empty = (o: Partial<RegistryProfile>): RegistryProfile => ({
    parcel: toParcel({ admCd: "1165010200", isMountain: false, lotMain: 1, lotSub: 0, roadAddr: "", jibunAddr: "", zipNo: null, sidoName: "", sigunguName: "", emdName: "", bdMgtSn: null, buildingName: null, isMultiFamily: false }),
    fetchedAt: "", sources: {}, titles: [], recap: [], floors: [], exposAreas: [], hubZones: [], landUse: [], landPrices: [], landChar: [], ...o,
  });
  const title = (mainPurpose: string, etcPurpose: string | null = null) => ({
    pk: null, dongName: null, isMain: true, registerKind: null, mainPurpose, etcPurpose, structure: null, etcStructure: null, siteArea: null,
    buildingArea: null, bcr: null, far: null, totalFloorArea: 200, floorsAbove: 3, floorsBelow: 0, households: null, families: null, units: null,
    useApprovalDate: null, permitDate: null, startDate: null, jibunAddr: null, roadAddr: null,
    height: null, seismicDesign: null, seismicCapacity: null, parkingSpaces: null, registerDataDate: null,
  } as RegistryProfile["titles"][number]);

  it("표제부 없음 → 무허가 가능성 안내", () => {
    expect(prefillFromRegistry(empty({})).reviewHints.join()).toMatch(/무허가/);
  });
  it("근생 주용도 → 유형 미지정 + 제3조 제1항 제3호 안내", () => {
    const p = prefillFromRegistry(empty({ titles: [title("제2종근린생활시설")] }));
    expect(p.eligibility.buildingType).toBeUndefined();
    expect(p.reviewHints.join()).toMatch(/제3호/);
  });
  it("아파트·연립 → 대상 아님 안내", () => {
    expect(prefillFromRegistry(empty({ titles: [title("공동주택", "연립주택")] })).reviewHints.join()).toMatch(/다세대주택만/);
  });
  it("단독주택 / 다가구주택 분류", () => {
    expect(prefillFromRegistry(empty({ titles: [title("단독주택")] })).eligibility.buildingType).toBe("detached");
    expect(prefillFromRegistry(empty({ titles: [title("단독주택", "다가구주택")] })).eligibility.buildingType).toBe("multi_household");
  });
  it("제외구역 '저촉'(일부 걸침)은 자동 부적합이 아니라 확인 요청", () => {
    const p = prefillFromRegistry(empty({ titles: [title("단독주택")], landUse: [{ name: "개발제한구역", code: null, relation: "conflicting" }] }));
    expect(p.eligibility.zones).toBeUndefined();
    expect(p.reviewHints.join()).toMatch(/개발제한구역에 일부 저촉/);
  });
  it("정비구역·보전산지·접도구역 '포함'은 각각 제외구역으로", () => {
    const p = prefillFromRegistry(empty({
      titles: [title("단독주택")],
      landUse: [
        { name: "주택재개발정비구역", code: null, relation: "included" },
        { name: "공익용산지", code: null, relation: "included" },
        { name: "접도구역", code: null, relation: "included" },
      ],
    }));
    expect(p.eligibility.zones?.map((z) => z.zone).sort()).toEqual(["protected_forest", "redevelopment_zone", "road_side_zone"]);
  });
  it("맹지 → 도로 요건 확인 안내", () => {
    const p = prefillFromRegistry(empty({ titles: [title("단독주택")], landChar: [{ landCategory: "대", area: 100, roadSide: "맹지", useSituation: null, year: 2025 }] }));
    expect(p.reviewHints.join()).toMatch(/맹지/);
  });
});
