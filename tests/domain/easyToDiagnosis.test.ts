import { describe, expect, it } from "vitest";
import { easyToDiagnosis } from "@/domain/easyToDiagnosis";
import type { EasyAnswers } from "@/domain/easyCheck";

const base: EasyAnswers = { violations: [], building: "unknown", completed: "unknown", size: "unknown", residentialHalf: "unknown", area: "unknown", paid: "unknown" };

describe("1분 자가진단 → 정밀진단", () => {
  it("건물·위반·넓이·이행강제금 횟수를 옮긴다", () => {
    const s = easyToDiagnosis({ a: { ...base, building: "villa", violations: ["rooftop"], area: "a20", completed: "yes", paid: "2" }, place: null });
    expect(s).toEqual({ building: "villa", items: [{ type: "rooftop", area: 15, structure: null, year: null }], completed: "yes", priorCount: 2, place: null });
  });
  it("넓이는 넓이가 늘어나는 항목에 나눠 넣는다", () => {
    const s = easyToDiagnosis({ a: { ...base, violations: ["rooftop", "balcony", "split_units"], area: "a33" }, place: null });
    expect(s.items).toEqual([{ type: "rooftop", area: 13.5, structure: null, year: null }, { type: "balcony", area: 13.5, structure: null, year: null }, { type: "split_units", area: null, structure: null, year: null }]);
  });
  it("넓이가 안 늘어나는 위반만 있으면 그 항목에 넣는다", () => {
    expect(easyToDiagnosis({ a: { ...base, building: "ngs_building", violations: ["ngs_housing"], area: "a66" }, place: null }).items)
      .toEqual([{ type: "ngs_housing", area: 50, structure: null, year: null }]);
  });
  it("늘린 부분 구조는 넓이가 늘어나는 항목에만 옮긴다", () => {
    const s = easyToDiagnosis({ a: { ...base, violations: ["rooftop", "split_units"], area: "a20", partStructure: "panel" }, place: null });
    expect(s.items.map((x) => x.structure)).toEqual(["panel", null]);
    const same = easyToDiagnosis({ a: { ...base, violations: ["rooftop"], area: "a20", partStructure: "same" }, place: null });
    expect(same.items[0]!.structure).toBeNull();
  });
  it("모름은 빈칸으로 둔다", () => {
    const s = easyToDiagnosis({ a: { ...base, violations: ["unknown"], paid: "5plus" }, place: null });
    expect(s).toMatchObject({ building: null, items: [], completed: "unknown", priorCount: 5 });
  });
  it("지은 때를 골랐으면 구간의 가장 늦은 해를 넘기고, 모르면 정밀진단 기본값", () => {
    const s = easyToDiagnosis({ a: { ...base, violations: ["rooftop", "split_units"], area: "a20", partBuilt: "old" }, place: null });
    expect(s.items.map((x) => x.year)).toEqual([2015, null]);
    const u = easyToDiagnosis({ a: { ...base, violations: ["rooftop"], area: "a20" }, place: null });
    expect(u.items[0]!.year).toBeNull();
  });
});
