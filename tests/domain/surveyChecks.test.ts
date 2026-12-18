import { describe, expect, it } from "vitest";
import { checkResult, checkText, fillPreset, suggestedPreset, SURVEY_CHECKS } from "@/domain/surveyChecks";

const item = (id: string) => SURVEY_CHECKS.find((x) => x.id === id)!;

describe("현장조사 항목 미리 정한 문구", () => {
  it("현장조사서 조사 사항 칸이 모두 있다", () => {
    expect(SURVEY_CHECKS.map((x) => x.cell)).toEqual(["s.safe", "s.road", "s.roadLen", "s.water", "s.sewer", "s.structSafe", "s.fire", "s.hyg", "s.evac", "s.plan"]);
  });
  it("도로: 3m 이상 적합 (도로 4m)", () => {
    expect(checkText(item("road"), { preset: "ok" })).toBe("전면도로 3m 이상 확보 — 적합 (도로 4m)");
  });
  it("도로: 3m 미만 부적합, 단서 소화전 직선거리 19m", () => {
    const t = checkText(item("road"), { preset: "cond", vals: { w: "2" } });
    expect(t).toBe("전면도로 3m 미만 — 부적합 (도로 2m), 단서: 소화전으로부터 직선거리 19m");
    expect(checkResult(item("road"), { preset: "cond" })).toBe("cond");
  });
  it("입력한 도로 폭이 맞는 문구의 기본값, 고친 숫자가 우선", () => {
    expect(checkText(item("road"), { preset: "ok" }, { roadWidthM: 6 })).toContain("도로 6m");
    expect(checkText(item("road"), { preset: "ok", vals: { w: "5.5" } }, { roadWidthM: 6 })).toContain("도로 5.5m");
  });
  it("도로 2m 사건이라도 「3m 이상 적합」 문구에는 2m가 들어가지 않음", () => {
    const pick = { preset: "cond", vals: { w: "2" } };
    expect(fillPreset(item("road"), "ok", pick, { roadWidthM: 2 })).toBe("전면도로 3m 이상 확보 — 적합 (도로 4m)");
    expect(fillPreset(item("road"), "cond", undefined, { roadWidthM: 2.5 })).toContain("도로 2.5m");
  });
  it("직접 쓴 문구가 가장 우선", () => {
    expect(checkText(item("road"), { preset: "ok", text: "막다른 도로 4m, 길이 30m" })).toBe("막다른 도로 4m, 길이 30m");
  });
  it("입력값으로 문구 제안: 도로 폭·적용 제외 구역", () => {
    expect(suggestedPreset(item("road"), { roadWidthM: 4 })).toBe("ok");
    expect(suggestedPreset(item("road"), { roadWidthM: 2.5 })).toBe("cond");
    expect(suggestedPreset(item("plan"), { hasZones: false })).toBe("ok");
    expect(suggestedPreset(item("plan"), { hasZones: true })).toBe("check");
    expect(suggestedPreset(item("safe"), { roadWidthM: 4 })).toBeUndefined();
  });
  it("고르지 않으면 빈칸", () => {
    expect(checkText(item("water"), undefined)).toBe("");
  });
});
