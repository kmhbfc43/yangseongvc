/**
 * 행정안전부 도로명주소 검색 API (business.juso.go.kr)
 * Address text → candidates → parcel codes used by every other source.
 */
import { cleanAddressQuery } from "@/addressQuery";
import { asArray, getText, parseJson, qs, SourceError, str, type HttpOptions } from "./http";

export { cleanAddressQuery };
const SOURCE = "juso";
const ENDPOINT = "https://business.juso.go.kr/addrlink/addrLinkApi.do";

export interface AddressCandidate {
  roadAddr: string;
  jibunAddr: string;
  zipNo: string | null;
  /** 법정동코드 10자리 = 시군구 5 + 법정동 5 */
  admCd: string;
  sidoName: string;
  sigunguName: string;
  emdName: string;
  /** 산 여부 */
  isMountain: boolean;
  lotMain: number;
  lotSub: number;
  /** 건물관리번호 */
  bdMgtSn: string | null;
  buildingName: string | null;
  /** 공동주택 여부 (juso 기준) */
  isMultiFamily: boolean;
}

/** Parcel identifiers in every format our sources need */
export interface Parcel {
  sigunguCd: string; // 5
  bjdongCd: string; // 5
  platGbCd: "0" | "1"; // 건축HUB: 0 대지, 1 산
  bun: string; // 4, zero-padded
  ji: string; // 4, zero-padded
  /** 필지고유번호 19자리 (VWorld): 법정동10 + 산(1 일반/2 산) + 본번4 + 부번4 */
  pnu: string;
  jibunAddr: string;
  roadAddr: string;
  sidoName: string;
  sigunguName: string;
  bdMgtSn: string | null;
}

export async function searchAddress(keyword: string, key: string | undefined, opts: HttpOptions = {}): Promise<AddressCandidate[]> {
  if (!key) throw new SourceError("not_configured", SOURCE, "JUSO_API_KEY missing");
  const q = cleanAddressQuery(keyword);
  if (!q) return [];
  const url = `${ENDPOINT}?${qs({ confmKey: key, currentPage: 1, countPerPage: 10, keyword: q, resultType: "json" })}`;
  const data = parseJson(SOURCE, await getText(SOURCE, url, opts)) as {
    results?: { common?: { errorCode?: string; errorMessage?: string }; juso?: unknown };
  };
  const common = data.results?.common;
  if (!common) throw new SourceError("parse", SOURCE, "missing results.common");
  if (common.errorCode && common.errorCode !== "0") {
    const kind = ["E0001", "E0014", "E0015"].includes(common.errorCode) ? "auth" : common.errorCode.startsWith("E") ? "bad_request" : "http";
    throw new SourceError(kind, SOURCE, `${common.errorCode} ${common.errorMessage ?? ""}`);
  }
  return asArray<Record<string, unknown>>(data.results?.juso).map(toCandidate).filter((c): c is AddressCandidate => c !== null);
}

function toCandidate(j: Record<string, unknown>): AddressCandidate | null {
  const admCd = str(j.admCd);
  if (!admCd || !/^\d{10}$/.test(admCd)) return null;
  return {
    roadAddr: str(j.roadAddrPart1) ?? str(j.roadAddr) ?? "",
    jibunAddr: str(j.jibunAddr) ?? "",
    zipNo: str(j.zipNo),
    admCd,
    sidoName: str(j.siNm) ?? "",
    sigunguName: str(j.sggNm) ?? "",
    emdName: str(j.emdNm) ?? "",
    isMountain: str(j.mtYn) === "1",
    lotMain: Number(str(j.lnbrMnnm) ?? 0),
    lotSub: Number(str(j.lnbrSlno) ?? 0),
    bdMgtSn: str(j.bdMgtSn),
    buildingName: str(j.bdNm),
    isMultiFamily: str(j.bdKdcd) === "1",
  };
}

const pad4 = (n: number) => String(n).padStart(4, "0");

export function toParcel(c: AddressCandidate): Parcel {
  return {
    sigunguCd: c.admCd.slice(0, 5),
    bjdongCd: c.admCd.slice(5, 10),
    platGbCd: c.isMountain ? "1" : "0",
    bun: pad4(c.lotMain),
    ji: pad4(c.lotSub),
    pnu: `${c.admCd}${c.isMountain ? "2" : "1"}${pad4(c.lotMain)}${pad4(c.lotSub)}`,
    jibunAddr: c.jibunAddr,
    roadAddr: c.roadAddr,
    sidoName: c.sidoName,
    sigunguName: c.sigunguName,
    bdMgtSn: c.bdMgtSn,
  };
}
