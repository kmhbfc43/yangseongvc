/**
 * 국토교통부 건축HUB 건축물대장정보 서비스 (data.go.kr 15134735)
 * Base: https://apis.data.go.kr/1613000/BldRgstHubService
 *
 * Field names follow the long-standing 건축물대장 API schema. The portal page does not
 * list response fields, so each value is read through a list of candidate keys and the
 * first live run of scripts/probe-apis.ts should be used to confirm them (see DATA_PROFILE.md).
 */
import { asArray, gatewayError, getText, num, parseJson, qs, SourceError, str, ymd, type HttpOptions } from "./http";
import type { Parcel } from "./juso";

const SOURCE = "building_hub";
const BASE = "https://apis.data.go.kr/1613000/BldRgstHubService";

export const HUB_OPERATIONS = {
  title: "getBrTitleInfo", // 표제부
  recap: "getBrRecapTitleInfo", // 총괄표제부
  floors: "getBrFlrOulnInfo", // 층별개요
  exposArea: "getBrExposPubuseAreaInfo", // 전유공용면적
  zones: "getBrJijiguInfo", // 지역지구구역
  housePrice: "getBrHsprcInfo", // 주택가격
} as const;
export type HubOperation = keyof typeof HUB_OPERATIONS;

type Row = Record<string, unknown>;
const pick = (r: Row, ...keys: string[]) => {
  for (const k of keys) if (r[k] != null && r[k] !== "") return r[k];
  return null;
};

async function callAll(op: HubOperation, parcel: Parcel, key: string, opts: HttpOptions, maxPages = 20): Promise<Row[]> {
  const rows: Row[] = [];
  const pageSize = 100;
  for (let page = 1; page <= maxPages; page++) {
    const url = `${BASE}/${HUB_OPERATIONS[op]}?${qs({
      serviceKey: key, // already URL-encoded "Encoding" key works too; qs re-encodes the Decoding key
      sigunguCd: parcel.sigunguCd,
      bjdongCd: parcel.bjdongCd,
      platGbCd: parcel.platGbCd,
      bun: parcel.bun,
      ji: parcel.ji,
      numOfRows: pageSize,
      pageNo: page,
      _type: "json",
    })}`;
    const data = parseJson(`${SOURCE}.${op}`, await getText(`${SOURCE}.${op}`, url, opts)) as {
      response?: { header?: { resultCode?: string; resultMsg?: string }; body?: { items?: { item?: unknown } | string; totalCount?: unknown } };
    };
    const header = data.response?.header;
    if (!header) throw new SourceError("parse", `${SOURCE}.${op}`, "missing response.header");
    if (header.resultCode && header.resultCode !== "00") throw gatewayError(`${SOURCE}.${op}`, header.resultCode, header.resultMsg ?? "");
    const body = data.response?.body;
    const items = typeof body?.items === "object" && body.items ? asArray<Row>(body.items.item) : [];
    rows.push(...items);
    const total = num(body?.totalCount) ?? rows.length;
    if (rows.length >= total || items.length === 0) break;
  }
  return rows;
}

/* ── normalized records ─────────────────────────────────────────────── */

export interface TitleRecord {
  pk: string | null;
  dongName: string | null;
  isMain: boolean; // 주건축물 (vs 부속)
  registerKind: "general" | "collective" | null; // 일반 / 집합
  mainPurpose: string | null; // 주용도: 다세대주택, 다가구주택, 단독주택, 제2종근린생활시설 …
  etcPurpose: string | null;
  structure: string | null;
  etcStructure: string | null;
  siteArea: number | null; // 대지면적
  buildingArea: number | null; // 건축면적
  bcr: number | null; // 건폐율 %
  far: number | null; // 용적률 %
  totalFloorArea: number | null; // 연면적
  floorsAbove: number | null;
  floorsBelow: number | null;
  households: number | null; // 세대수
  families: number | null; // 가구수
  units: number | null; // 호수
  useApprovalDate: string | null; // 사용승인일
  permitDate: string | null;
  startDate: string | null;
  jibunAddr: string | null;
  roadAddr: string | null;
  /** 높이 (m) */
  height: number | null;
  /** 내진설계 적용 여부: true/false, null = 미기재 */
  seismicDesign: boolean | null;
  /** 내진능력 (기재된 경우) */
  seismicCapacity: string | null;
  /** 주차대수 합계 (옥내·옥외 자주식+기계식) */
  parkingSpaces: number | null;
  /** 대장 데이터 생성일 */
  registerDataDate: string | null;
}

export interface FloorRecord {
  dongName: string | null;
  underground: boolean;
  floorNo: number | null;
  floorLabel: string | null;
  mainPurpose: string | null;
  etcPurpose: string | null;
  structure: string | null;
  area: number | null;
  /** 연면적에서 제외되는 층 (areaExctYn) */
  excludedFromTotal: boolean;
}

export interface ExposAreaRecord {
  dongName: string | null;
  unitName: string | null; // 호명칭
  underground: boolean;
  floorNo: number | null;
  exclusive: boolean; // 전유(true) / 공용(false)
  mainPurpose: string | null;
  etcPurpose: string | null;
  area: number | null;
}

export interface ZoneRecord {
  kind: string | null; // 지역 / 지구 / 구역
  name: string | null;
  etc: string | null;
  representative: boolean;
}

/** "1" | "Y" → true, "0" | "N" → false, blank → null */
const yn = (v: unknown): boolean | null => {
  const s = str(v);
  if (s === "1" || s === "Y") return true;
  if (s === "0" || s === "N") return false;
  return null;
};
const sumNums = (r: Row, keys: string[]): number | null => {
  const vals = keys.map((k) => num(r[k])).filter((n): n is number => n != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};

const regKind = (v: unknown): TitleRecord["registerKind"] => {
  const s = str(v);
  if (!s) return null;
  if (s.includes("집합")) return "collective";
  if (s.includes("일반")) return "general";
  return null;
};

export const normalize = {
  title(r: Row): TitleRecord {
    return {
      pk: str(pick(r, "mgmBldrgstPk")),
      dongName: str(pick(r, "dongNm")),
      isMain: (str(pick(r, "mainAtchGbCdNm")) ?? "주건축물").includes("주"),
      registerKind: regKind(pick(r, "regstrGbCdNm")),
      mainPurpose: str(pick(r, "mainPurpsCdNm")),
      etcPurpose: str(pick(r, "etcPurps")),
      structure: str(pick(r, "strctCdNm")),
      etcStructure: str(pick(r, "etcStrct")),
      siteArea: num(pick(r, "platArea")),
      buildingArea: num(pick(r, "archArea")),
      bcr: num(pick(r, "bcRat")),
      far: num(pick(r, "vlRat")),
      totalFloorArea: num(pick(r, "totArea")),
      floorsAbove: num(pick(r, "grndFlrCnt")),
      floorsBelow: num(pick(r, "ugrndFlrCnt")),
      households: num(pick(r, "hhldCnt")),
      families: num(pick(r, "fmlyCnt")),
      units: num(pick(r, "hoCnt")),
      useApprovalDate: ymd(pick(r, "useAprDay")),
      permitDate: ymd(pick(r, "pmsDay")),
      startDate: ymd(pick(r, "stcnsDay")),
      jibunAddr: str(pick(r, "platPlc")),
      roadAddr: str(pick(r, "newPlatPlc")),
      height: num(pick(r, "heit")),
      seismicDesign: yn(pick(r, "rserthqkDsgnApplyYn")),
      seismicCapacity: str(pick(r, "rserthqkAblty")),
      parkingSpaces: sumNums(r, ["indrAutoUtcnt", "oudrAutoUtcnt", "indrMechUtcnt", "oudrMechUtcnt"]),
      registerDataDate: ymd(pick(r, "crtnDay")),
    };
  },
  floor(r: Row): FloorRecord {
    return {
      dongName: str(pick(r, "dongNm")),
      underground: (str(pick(r, "flrGbCdNm")) ?? "").includes("지하"),
      floorNo: num(pick(r, "flrNo")),
      floorLabel: str(pick(r, "flrNoNm")),
      mainPurpose: str(pick(r, "mainPurpsCdNm")),
      etcPurpose: str(pick(r, "etcPurps")),
      structure: str(pick(r, "strctCdNm")),
      area: num(pick(r, "area")),
      excludedFromTotal: yn(pick(r, "areaExctYn")) === true,
    };
  },
  expos(r: Row): ExposAreaRecord {
    return {
      dongName: str(pick(r, "dongNm")),
      unitName: str(pick(r, "hoNm")),
      underground: (str(pick(r, "flrGbCdNm")) ?? "").includes("지하"),
      floorNo: num(pick(r, "flrNo")),
      exclusive: (str(pick(r, "exposPubuseGbCdNm")) ?? "").includes("전유"),
      mainPurpose: str(pick(r, "mainPurpsCdNm")),
      etcPurpose: str(pick(r, "etcPurps")),
      area: num(pick(r, "area")),
    };
  },
  zone(r: Row): ZoneRecord {
    return {
      kind: str(pick(r, "jijiguGbCdNm")),
      name: str(pick(r, "jijiguCdNm")),
      etc: str(pick(r, "etcJijigu")),
      representative: str(pick(r, "reprYn")) === "1" || str(pick(r, "reprYn")) === "Y",
    };
  },
};

/** 건축HUB 주택가격 (개별·공동주택 공시가격이 대장에 연계된 값) */
export interface HubHousePriceRecord {
  dongName: string | null;
  unitName: string | null;
  price: number | null; // 원
  baseDate: string | null; // 기준일 (YYYY-MM-DD)
}

export interface HubResult {
  titles: TitleRecord[];
  recap: TitleRecord[];
  floors: FloorRecord[];
  exposAreas: ExposAreaRecord[];
  zones: ZoneRecord[];
}

interface HubRecordMap {
  title: TitleRecord;
  recap: TitleRecord;
  floors: FloorRecord;
  exposArea: ExposAreaRecord;
  zones: ZoneRecord;
  housePrice: HubHousePriceRecord;
}

const NORMALIZERS: { [K in HubOperation]: (r: Row) => HubRecordMap[K] } = {
  title: normalize.title,
  recap: normalize.title,
  floors: normalize.floor,
  exposArea: normalize.expos,
  zones: normalize.zone,
  housePrice: (r) => ({
    dongName: str(pick(r, "dongNm")),
    unitName: str(pick(r, "hoNm")),
    price: num(pick(r, "hsprc", "hsPrc", "housePc")),
    baseDate: ymd(pick(r, "stdDay", "stdrDay", "baseDay", "crtnDay")),
  }),
};

/** Fetch one operation, normalized. Throws SourceError. */
export async function fetchHub<K extends HubOperation>(op: K, parcel: Parcel, key: string | undefined, opts: HttpOptions = {}): Promise<HubRecordMap[K][]> {
  if (!key) throw new SourceError("not_configured", SOURCE, "DATA_GO_KR_KEY missing");
  const rows = await callAll(op, parcel, key, opts, op === "exposArea" ? 20 : 3);
  return rows.map(NORMALIZERS[op]);
}
