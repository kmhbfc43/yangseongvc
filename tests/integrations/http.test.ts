import { describe, expect, it } from "vitest";
import { maintenanceUntil, parseJson, SourceError } from "@/integrations/http";

describe("데이터 대신 웹 페이지가 올 때 (VWorld 점검·차단 화면 등)", () => {
  it("페이지 제목과 본문 앞부분을 오류에 남긴다", () => {
    const html = `<!DOCTYPE HTML><html lang="ko"><head><meta charset="utf-8"><title>접근 거부</title><style>p{}</style></head>
      <body><h1>허용되지 않은 접근입니다</h1><p>요청 번호: 20:00</p><script>var x=1</script></body></html>`;
    try { parseJson("vworld.cadastral", html); throw new Error("no throw"); }
    catch (e) {
      expect(e).toBeInstanceOf(SourceError);
      expect((e as SourceError).message).toContain("[접근 거부]");
      expect((e as SourceError).message).toContain("허용되지 않은 접근입니다 요청 번호: 20:00");
      expect((e as SourceError).message).not.toContain("var x");
    }
  });
  it("data.go.kr XML 오류는 그대로 코드로 처리", () => {
    expect(() => parseJson("hub", "<OpenAPI_ServiceResponse><returnReasonCode>30</returnReasonCode><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></OpenAPI_ServiceResponse>"))
      .toThrow(/30 SERVICE_KEY/);
  });
});

describe("브이월드 점검 안내 페이지", () => {
  const page = `<!DOCTYPE HTML><html><head><title>브이월드</title></head><body><h2>브이월드 서비스 중단안내</h2>
    <p>브이월드의 디지털 트윈국토 5차 성과 적용으로 인하여 서비스가 중지될 예정입니다.</p>
    <table><tr><th>일 시</th><td>2026년 12월 18일(금) 18:00 ~ 12월 19일(토) 06:00</td></tr>
    <tr><th>사 유</th><td>브이월드서비스 고도화를 위한 시스템 점검 (모든 서비스 중단)</td></tr></table></body></html>`;
  it("점검(maintenance)으로 분류하고 끝나는 때를 뽑는다", () => {
    try { parseJson("vworld.cadastral", page); throw new Error("no throw"); }
    catch (e) {
      expect((e as SourceError).kind).toBe("maintenance");
      expect((e as SourceError).until).toBe("12월 19일(토) 06:00");
    }
  });
  it("연도가 붙은 끝 시각도 읽는다", () => {
    expect(maintenanceUntil("일시 2026년 12월 31일 22:00 ~ 2027년 1월 1일(금) 02:00 점검")).toBe("1월 1일(금) 02:00");
    expect(maintenanceUntil("점검 중입니다")).toBeUndefined();
  });
});
