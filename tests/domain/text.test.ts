import { expect, it } from "vitest";
import { nb } from "@/text";
it("가운뎃점 양옆에 연결 문자를 넣는다", () => {
  expect(nb("관할 시·군·구청이")).toBe("관할 시\u2060·\u2060군\u2060·\u2060구청이");
  expect(nb("무료 · 정부")).toBe("무료 · 정부");
});
