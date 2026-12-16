import { describe, expect, it } from "vitest";
import { cleanAddressQuery } from "@/integrations/juso";

describe("주소 검색어 정리", () => {
  it("정상 주소는 그대로", () => {
    expect(cleanAddressQuery("연남동 373-17")).toBe("연남동 373-17");
    expect(cleanAddressQuery("  올림픽로 99 ")).toBe("올림픽로 99");
    expect(cleanAddressQuery("서울 마포구 연남로 4-1 (연남동)")).toBe("서울 마포구 연남로 4-1 (연남동)");
  });
  it("스크립트·특수문자·SQL 예약어는 지움", () => {
    expect(cleanAddressQuery("<script>alert(1)</script>")).toBe("");
    expect(cleanAddressQuery("연남동<script>")).toBe("연남동");
    expect(cleanAddressQuery("연남동 373' OR 1=1")).toBe("연남동 373 1 1");
    expect(cleanAddressQuery("%%%==")).toBe("");
  });
  it("자음·모음만 있거나 한글이 없으면 빈 값", () => {
    expect(cleanAddressQuery("ㅇㅇㅇ")).toBe("");
    expect(cleanAddressQuery("ㅇㅇㅇ 연남동")).toBe("연남동");
    expect(cleanAddressQuery("12345")).toBe("");
    expect(cleanAddressQuery("동")).toBe("");
  });
});
