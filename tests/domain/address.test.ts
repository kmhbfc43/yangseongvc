import { describe, expect, it } from "vitest";
import { compactSiteAddress, siteAddress } from "@/domain/address";

describe("대지위치 표기 (괄호 안 중복 삭제)", () => {
  it("시도·시군구 중복과 건물명을 뺀다", () => {
    expect(siteAddress("서울특별시 마포구 연남로5길 24", "서울특별시 마포구 연남동 504-42 한일하이츠빌라"))
      .toBe("서울특별시 마포구 연남로5길 24 (연남동 504-42)");
  });
  it("읍·면까지 겹치면 읍·면도 뺀다", () => {
    expect(siteAddress("인천광역시 강화군 강화읍 강화대로 1", "인천광역시 강화군 강화읍 관청리 123"))
      .toBe("인천광역시 강화군 강화읍 강화대로 1 (관청리 123)");
  });
  it("산 번지", () => {
    expect(siteAddress("경기도 양평군 양서면 양수로 10", "경기도 양평군 양서면 양수리 산 12-3")).toBe("경기도 양평군 양서면 양수로 10 (양수리 산 12-3)");
    expect(siteAddress("경기도 양평군 양서면 양수로 10", "경기도 양평군 양서면 양수리 산12-3 ○○빌라")).toBe("경기도 양평군 양서면 양수로 10 (양수리 산12-3)");
  });
  it("저장된 긴 문자열도 줄이고, 다른 형식은 그대로", () => {
    expect(compactSiteAddress("서울특별시 마포구 연남로 1 (지번 서울특별시 마포구 동교동 123-4)")).toBe("서울특별시 마포구 연남로 1 (동교동 123-4)");
    expect(compactSiteAddress("직접 쓴 주소 101호")).toBe("직접 쓴 주소 101호");
    expect(compactSiteAddress(null)).toBe("");
  });
  it("한쪽이 비면 다른 쪽만", () => {
    expect(siteAddress("", "서울특별시 마포구 동교동 1")).toBe("서울특별시 마포구 동교동 1");
    expect(siteAddress("서울특별시 마포구 연남로 1", "")).toBe("서울특별시 마포구 연남로 1");
  });
});
