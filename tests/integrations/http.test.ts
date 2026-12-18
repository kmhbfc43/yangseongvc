import { describe, expect, it } from "vitest";
import { parseJson, SourceError } from "@/integrations/http";

describe("데이터 대신 웹 페이지가 올 때 (VWorld 점검·차단 화면 등)", () => {
  it("페이지 제목과 본문 앞부분을 오류에 남긴다", () => {
    const html = `<!DOCTYPE HTML><html lang="ko"><head><meta charset="utf-8"><title>서비스 점검 안내</title><style>p{}</style></head>
      <body><h1>시스템 점검 중입니다</h1><p>점검 시간: 20:00 ~ 24:00</p><script>var x=1</script></body></html>`;
    try { parseJson("vworld.cadastral", html); throw new Error("no throw"); }
    catch (e) {
      expect(e).toBeInstanceOf(SourceError);
      expect((e as SourceError).message).toContain("[서비스 점검 안내]");
      expect((e as SourceError).message).toContain("시스템 점검 중입니다 점검 시간: 20:00 ~ 24:00");
      expect((e as SourceError).message).not.toContain("var x");
    }
  });
  it("data.go.kr XML 오류는 그대로 코드로 처리", () => {
    expect(() => parseJson("hub", "<OpenAPI_ServiceResponse><returnReasonCode>30</returnReasonCode><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></OpenAPI_ServiceResponse>"))
      .toThrow(/30 SERVICE_KEY/);
  });
});
