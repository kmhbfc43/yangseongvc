/**
 * Response fixtures in the documented shapes of each API (values are fictitious).
 * After the first live run, scripts/probe-apis.ts saves real responses to
 * tests/fixtures/live/ — compare against these and adjust if field names differ.
 */
import type { FetchLike } from "@/integrations/http";

export const JUSO_OK = {
  results: {
    common: { errorCode: "0", errorMessage: "정상", totalCount: "1" },
    juso: [
      {
        roadAddr: "서울특별시 서초구 언남로11길 7-19 (양재동)",
        roadAddrPart1: "서울특별시 서초구 언남로11길 7-19",
        jibunAddr: "서울특별시 서초구 양재동 275-4",
        zipNo: "06778",
        admCd: "1165010200",
        siNm: "서울특별시",
        sggNm: "서초구",
        emdNm: "양재동",
        mtYn: "0",
        lnbrMnnm: "275",
        lnbrSlno: "4",
        bdMgtSn: "1165010200102750004000001",
        bdNm: "",
        bdKdcd: "1",
      },
    ],
  },
};

export const JUSO_BAD_KEY = { results: { common: { errorCode: "E0001", errorMessage: "승인되지 않은 KEY 입니다." }, juso: null } };

const hub = (items: unknown, total?: number) => ({
  response: {
    header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
    body: { items: items === null ? "" : { item: items }, numOfRows: 100, pageNo: 1, totalCount: total ?? (Array.isArray(items) ? items.length : items ? 1 : 0) },
  },
});

export const HUB_TITLE = hub({
  // single object (not array) on purpose: the API does this for one result
  mgmBldrgstPk: "11650-100000001",
  dongNm: "",
  mainAtchGbCdNm: "주건축물",
  regstrGbCdNm: "집합",
  mainPurpsCdNm: "다세대주택",
  etcPurps: "다세대주택(14세대), 제2종근린생활시설",
  strctCdNm: "철근콘크리트구조",
  etcStrct: "",
  platArea: "298.4",
  archArea: "178.12",
  bcRat: "59.69",
  vlRat: "187.47",
  totArea: "559.42",
  grndFlrCnt: "5",
  ugrndFlrCnt: "0",
  hhldCnt: "14",
  fmlyCnt: "0",
  hoCnt: "0",
  useAprDay: "20151120",
  pmsDay: "20140701",
  stcnsDay: "20140818",
  platPlc: "서울특별시 서초구 양재동 275-4번지",
  newPlatPlc: " 서울특별시 서초구 언남로11길 7-19",
});
export const HUB_RECAP_EMPTY = hub(null);
export const HUB_FLOORS = hub([
  { flrGbCdNm: "지상", flrNo: "1", flrNoNm: "1층", mainPurpsCdNm: "제2종근린생활시설", etcPurps: "사무소", strctCdNm: "철근콘크리트구조", area: "120" },
  { flrGbCdNm: "지상", flrNo: "2", flrNoNm: "2층", mainPurpsCdNm: "공동주택", etcPurps: "다세대주택", strctCdNm: "철근콘크리트구조", area: "109.855" },
  { flrGbCdNm: "지상", flrNo: "3", flrNoNm: "3층", mainPurpsCdNm: "공동주택", etcPurps: "다세대주택", strctCdNm: "철근콘크리트구조", area: "109.855" },
  { flrGbCdNm: "지상", flrNo: "4", flrNoNm: "4층", mainPurpsCdNm: "공동주택", etcPurps: "다세대주택", strctCdNm: "철근콘크리트구조", area: "109.855" },
  { flrGbCdNm: "지상", flrNo: "5", flrNoNm: "5층", mainPurpsCdNm: "공동주택", etcPurps: "다세대주택", strctCdNm: "철근콘크리트구조", area: "109.855" },
]);
export const HUB_EXPOS = hub([
  { dongNm: "", hoNm: "402호", flrGbCdNm: "지상", flrNo: "4", exposPubuseGbCdNm: "전유", mainPurpsCdNm: "다세대주택", area: "41.2" },
  { dongNm: "", hoNm: "402호", flrGbCdNm: "지상", flrNo: "4", exposPubuseGbCdNm: "공용", mainPurpsCdNm: "계단실", area: "6.1" },
  { dongNm: "", hoNm: "501호", flrGbCdNm: "지상", flrNo: "5", exposPubuseGbCdNm: "전유", mainPurpsCdNm: "다세대주택", area: "39.8" },
  { dongNm: "", hoNm: "501호", flrGbCdNm: "지상", flrNo: "5", exposPubuseGbCdNm: "전유", mainPurpsCdNm: "다세대주택", area: "2.0" }, // split row → summed
  { dongNm: "", hoNm: "101호", flrGbCdNm: "지상", flrNo: "1", exposPubuseGbCdNm: "전유", mainPurpsCdNm: "제2종근린생활시설", area: "60" },
]);
export const HUB_ZONES = hub([{ jijiguGbCdNm: "지역", jijiguCdNm: "제2종일반주거지역", etcJijigu: "", reprYn: "1" }]);

export const HUB_KEY_ERROR_XML = `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`;

export const VW_LANDUSE = {
  landUses: {
    field: [
      { pnu: "1165010200102750004", prposAreaDstrcCode: "UQA122", prposAreaDstrcCodeNm: "제2종일반주거지역", cnflcAt: "1", cnflcAtNm: "포함" },
      { pnu: "1165010200102750004", prposAreaDstrcCode: "UQS133", prposAreaDstrcCodeNm: "소로2류(폭 8M~10M)", cnflcAt: "2", cnflcAtNm: "저촉" },
      { pnu: "1165010200102750004", prposAreaDstrcCode: "UBA100", prposAreaDstrcCodeNm: "가축사육제한구역", cnflcAt: "1", cnflcAtNm: "포함" },
      { pnu: "1165010200102750004", prposAreaDstrcCode: "UDV100", prposAreaDstrcCodeNm: "개발제한구역", cnflcAt: "3", cnflcAtNm: "접합" },
    ],
    totalCount: "4", resultCode: "", resultMsg: "",
  },
};
export const VW_PRICE_EMPTY = { indvdLandPrices: { field: [], totalCount: "0", resultCode: "", resultMsg: "" } };
export const VW_PRICE = { indvdLandPrices: { field: [{ pnu: "1165010200102750004", stdrYear: "2025", stdrMt: "01", pblntfPclnd: "6850000" }], totalCount: "1" } };
export const VW_CHAR = {
  landCharacterstics: {
    field: [{ pnu: "1165010200102750004", stdrYear: "2025", lndcgrCodeNm: "대", lndpclAr: "298.4", roadSideCodeNm: "세로(불)", ladUseSittnNm: "다세대" }],
    totalCount: "1",
  },
};
/* 일괄 불러오기 (토지대장·주택가격·지적 경계) — 값은 가상 */
export const VW_LADFRL = {
  ladfrlVOList: {
    ladfrlVOList: [{ pnu: "1165010200102750004", ldCodeNm: "서울특별시 서초구 양재동", mnnmSlno: "275-4", regstrSeCodeNm: "토지대장", lndcgrCodeNm: "대", lndpclAr: "298.4", posesnSeCodeNm: "개인", cnrsPsnCo: "3", lastUpdtDt: "2026-11-30" }],
    totalCount: "1", numOfRows: "100", pageNo: "1",
  },
};
export const VW_HOUSE_EMPTY = { indvdHousingPrices: { field: [], totalCount: "0" } };
export const VW_HOUSE = { indvdHousingPrices: { field: [{ pnu: "1165010200102750004", stdrYear: "2026", stdrMt: "01", housePc: "812000000", calcPlotAr: "298.4", buldCalcTotAr: "559.42" }], totalCount: "1" } };
export const VW_APART = {
  apartHousingPrices: {
    field: [
      { pnu: "1165010200102750004", stdrYear: "2025", aphusNm: "양재빌라", dongNm: "", hoNm: "402", prvuseAr: "41.2", pblntfPc: "301000000" },
      { pnu: "1165010200102750004", stdrYear: "2025", aphusNm: "양재빌라", dongNm: "", hoNm: "501", prvuseAr: "41.8", pblntfPc: "305000000" },
    ],
    totalCount: "2",
  },
};
export const HUB_HSPRC = hub([{ dongNm: "", hoNm: "", hsprc: "300000000", stdDay: "20250101" }]);
/** 10m × 10m 정사각형 근처 (양재동) */
const sq = (lat: number, lng: number, m: number) => {
  const dLat = m / 111_195, dLng = m / (111_195 * Math.cos((lat * Math.PI) / 180));
  return [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat], [lng, lat + dLat], [lng, lat]]];
};
export const VW_CADASTRAL = (sizeM = 17.27) => ({
  response: { status: "OK", result: { featureCollection: { features: [{ geometry: { type: "Polygon", coordinates: sq(37.4706, 127.0381, sizeM) }, properties: { pnu: "1165010200102750004", jibun: "275-4대" } }] } } },
});

export const VW_KEY_ERROR = { response: { status: "ERROR", error: { code: "INCORRECT_KEY", text: "인증키 정보가 올바르지 않습니다." } } };

/** URL-routing fake fetch. Unmatched URLs fail loudly so tests never hit the network. */
export function fakeFetch(routes: [RegExp, string | object | ((url: string) => string | object)][], calls: string[] = []): FetchLike {
  return async (url) => {
    calls.push(url);
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) throw new Error(`unrouted URL in test: ${url}`);
    const v = typeof hit[1] === "function" ? hit[1](url) : hit[1];
    const text = typeof v === "string" ? v : JSON.stringify(v);
    return { ok: true, status: 200, text: async () => text };
  };
}

export const HAPPY_ROUTES = (year: number): [RegExp, string | object | ((u: string) => string | object)][] => [
  [/addrLinkApi/, JUSO_OK],
  [/getBrTitleInfo/, HUB_TITLE],
  [/getBrRecapTitleInfo/, HUB_RECAP_EMPTY],
  [/getBrFlrOulnInfo/, HUB_FLOORS],
  [/getBrExposPubuseAreaInfo/, HUB_EXPOS],
  [/getBrJijiguInfo/, HUB_ZONES],
  [/getLandUseAttr/, VW_LANDUSE],
  [/getIndvdLandPriceAttr/, (u) => (u.includes(`stdrYear=${year}`) ? VW_PRICE_EMPTY : VW_PRICE)],
  [/getLandCharacteristics/, VW_CHAR],
  [/ladfrlList/, VW_LADFRL],
  [/getIndvdHousingPriceAttr/, VW_HOUSE],
  [/getApartHousingPriceAttr/, (u) => (u.includes(`stdrYear=${year}`) ? { apartHousingPrices: { field: [], totalCount: "0" } } : VW_APART)],
  [/getBrHsprcInfo/, HUB_HSPRC],
  [/LP_PA_CBND_BUBUN/, VW_CADASTRAL()],
];
