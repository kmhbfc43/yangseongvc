import { describe, expect, it } from "vitest";
import { summarizePlan, type BuildingBefore, type PlanItem } from "@/domain";

const before: BuildingBefore = {
  totalFloorArea: 386.2, farFloorArea: null, buildingArea: 132.2, siteArea: 264.5, floorsAbove: 3, floorsBelow: 0,
  structure: "철근콘크리트구조", mainPurpose: "다가구주택", bcr: 49.98, far: 146.01,
};
const item = (p: Partial<PlanItem>): PlanItem => ({ floor: "", label: "", kind: "unpermitted", area: 0, structure: "", usage: "", createsFloorArea: true, addsFootprint: false, addsStorey: false, ...p });
const row = (s: ReturnType<typeof summarizePlan>, label: string) => s.rows.find((r) => r.label === label)!;

describe("변경 후 양성화 내역 — 변경 전 → 변경 후 개요", () => {
  it("옥탑 증축(층수 증가) + 1층 마당 창고(건축면적 증가)", () => {
    const s = summarizePlan(before, [
      item({ floor: "옥탑", label: "옥탑방", area: 24.5, structure: "light_steel" as PlanItem["structure"], addsStorey: true }),
      item({ floor: "마당", label: "창고", area: 10, structure: "panel" as PlanItem["structure"], usage: "warehouse" as PlanItem["usage"], addsFootprint: true }),
    ]);
    expect(row(s, "연면적")).toMatchObject({ before: "386.2㎡", after: "420.7㎡ (+34.5㎡)", changed: true });
    expect(row(s, "건축면적").after).toBe("142.2㎡ (+10㎡)");
    expect(row(s, "건폐율").after).toBe("53.76%"); // 142.2 / 264.5
    expect(row(s, "용적률").after).toBe("159.05%"); // (146.01% × 264.5 + 34.5) / 264.5
    expect(row(s, "층수")).toMatchObject({ before: "지상 3층", after: "지상 4층" });
    expect(row(s, "구조").after).toMatch(/^철근콘크리트구조 \(양성화 부분: .+\)$/);
    expect(row(s, "용도").after).toMatch(/^다가구주택 \(일부 .+\)$/);
    expect(row(s, "행위 구분").after).toBe("증축");
    expect(s.addedFloorArea).toBe(34.5);
  });
  it("지하 증축은 용적률에 넣지 않음, 지하 층수는 지하로", () => {
    const s = summarizePlan(before, [item({ floor: "지하1층", area: 50, addsStorey: true })]);
    expect(row(s, "용적률").after).toBe("146.01%");
    expect(row(s, "연면적").after).toBe("436.2㎡ (+50㎡)");
    expect(row(s, "층수").after).toBe("지상 3층, 지하 1층");
  });
  it("기타 위반(대수선)만 있으면 면적은 그대로, 행위는 대수선", () => {
    const s = summarizePlan(before, [item({ kind: "other", area: 30, createsFloorArea: false, label: "내력벽 철거" })]);
    expect(row(s, "연면적").changed).toBe(false);
    expect(row(s, "행위 구분").after).toBe("대수선");
  });
  it("근생 주택 사용이면 용도변경도", () => {
    expect(row(summarizePlan(before, [item({ area: 5 })], { nfHousing: true }), "행위 구분").after).toBe("증축, 용도변경");
  });
  it("확인할 점: 옥탑인데 층수 증가 안 고름, 1층·마당인데 건축면적 증가 안 고름", () => {
    const s = summarizePlan(before, [item({ floor: "옥탑", area: 20 }), item({ floor: "1층", area: 8 })]);
    expect(s.hints.join("\n")).toMatch(/옥탑 부분이 있습니다/);
    expect(s.hints.join("\n")).toMatch(/1층·마당·별동 증축/);
  });
  it("대장 없음: 변경 전은 비고 늘어난 면적만", () => {
    const s = summarizePlan(null, [item({ area: 12 })]);
    expect(row(s, "연면적")).toMatchObject({ before: null, after: "+12㎡" });
    expect(s.rows.some((r) => r.label === "건폐율")).toBe(false);
  });
  it("입력이 없으면 안내", () => {
    expect(summarizePlan(before, []).hints[0]).toMatch(/한 줄 이상/);
  });
});
