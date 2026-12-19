import { describe, expect, it } from "vitest";
import { committeeDeadline, itemsFor, itemState, partSummary, PERMIT_ITEMS, type PermitFacts } from "@/domain/permitChecklist";
import { agencyFor } from "@/domain/agency";
import { localOrdinance } from "@/domain/rules";

const base: PermitFacts = {
  buildingType: "multi_unit", completed: "yes", residentialRatio: 1, areaVerdict: "ok", zones: [],
  landRight: "owned", roadWidthM: 4, works: { extension: true, repair: false, useChange: false },
  unitIncrease: false, nfHousing: false, parkingRequired: false, unpaid: "no", detachedMax: null,
};
const item = (id: string) => PERMIT_ITEMS.find((x) => x.id === id)!;
const pick = (id: string, f: PermitFacts = base) => itemState(item(id), f, undefined).option;

describe("인허가 종합 검토 체크리스트", () => {
  it("항목 id가 겹치지 않고 서식의 세 단계를 모두 가짐", () => {
    const ids = PERMIT_ITEMS.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(PERMIT_ITEMS.map((x) => x.part))).toEqual(new Set(["scope", "report", "approval"]));
    expect(PERMIT_ITEMS.filter((x) => x.part === "scope")).toHaveLength(5);
  });

  it("입력으로 답을 미리 고름", () => {
    expect(pick("s.completion")).toBe("ok");
    expect(pick("s.completion", { ...base, completed: "no" })).toBe("bad");
    expect(pick("s.completion", { ...base, completed: "unknown" })).toBeNull();
    expect(pick("s.ratio", { ...base, residentialRatio: 0.4 })).toBe("bad");
    expect(pick("s.area", { ...base, areaVerdict: "partial" })).toBeNull();
    expect(pick("s.zones")).toBe("none");
    expect(pick("s.zones", { ...base, zones: null })).toBeNull();
    expect(pick("s.zones", { ...base, zones: [{ exceptionApplies: false }] })).toBe("hit");
    expect(pick("s.zones", { ...base, zones: [{ exceptionApplies: true }] })).toBeNull();
    expect(pick("s.prior")).toBeNull();
    expect(pick("r.road", { ...base, roadWidthM: 2.5 })).toBe("fix");
    expect(pick("r.land", { ...base, landRight: "unknown" })).toBe("fix");
    expect(pick("r.parking", { ...base, nfHousing: true, parkingRequired: true })).toBe("required");
    expect(pick("a.parking")).toBe("na");
  });

  it("저장한 답이 자동 답보다 우선, 없는 선택지는 무시", () => {
    expect(itemState(item("r.road"), { ...base, roadWidthM: 2 }, "ok")).toEqual({ option: "ok", auto: false });
    expect(itemState(item("r.road"), base, "nonsense")).toEqual({ option: "ok", auto: true });
  });

  it("행위 구분에 맞는 항목만 보임", () => {
    const ids = (f: PermitFacts) => itemsFor(f).map((x) => x.id);
    expect(ids(base)).toContain("r.structure");
    expect(ids(base)).not.toContain("r.fire");
    const nf = { ...base, works: { extension: false, repair: false, useChange: true }, nfHousing: true };
    expect(ids(nf)).toEqual(expect.arrayContaining(["r.fire", "a.useChange"]));
    expect(ids(nf)).not.toContain("r.structure");
    // 행위를 하나도 모르면 다 보여 줌
    expect(ids({ ...base, works: { extension: false, repair: false, useChange: false } })).toContain("r.structure");
  });

  it("단계 요약: 부적합·보완만 문제로 셈", () => {
    const s = partSummary({ ...base, roadWidthM: 2, parkingRequired: true }, "report", {});
    expect(s.problems).toBe(1);
    expect(s.answered).toBeLessThan(s.total);
  });

  it("심의 기한은 신고일부터 30일", () => {
    expect(committeeDeadline("2027-01-10")).toBe("2027-02-09");
    expect(committeeDeadline(null)).toBeNull();
  });

  it("조례 상한이 있으면 단독주택 기준 문구에 그 값", () => {
    expect(item("s.area").criteria({ ...base, detachedMax: 330 }).join()).toContain("330㎡ 이하 (조례)");
    expect(item("s.area").criteria(base).join()).toContain("165㎡ 이하");
  });
});

describe("주소로 기관 정하기", () => {
  it.each([
    ["경기도 부천시 원미구 중동로 1", { head: "원미구청장", committee: "부천시", office: "원미구청" }],
    ["인천광역시 강화군 강화읍 1", { head: "강화군수", committee: "강화군", office: "강화군청" }],
    ["서울특별시 강남구 테헤란로 1", { head: "강남구청장", committee: "강남구", office: "강남구청" }],
    ["경기도 김포시 사우동 1", { head: "김포시장", committee: "김포시", office: "김포시청" }],
    ["세종특별자치시 한누리대로 1", { head: "세종특별자치시장", committee: "세종특별자치시", office: "세종특별자치시청" }],
    ["제주특별자치도 제주시 연동 1", { head: "제주시장", committee: "제주시", office: "제주시청" }],
  ])("%s", (addr, want) => expect(agencyFor(addr)).toEqual(want));

  it("주소가 없으면 null", () => expect(agencyFor("")).toBeNull());
});

describe("지자체 조례", () => {
  it("부천시는 단독주택 330㎡", () => {
    expect(localOrdinance("경기도 부천시 원미구 중동로 1")?.detachedFloorAreaMax).toBe(330);
    expect(localOrdinance("인천광역시 강화군 강화읍 1")).toBeNull();
    expect(localOrdinance(null)).toBeNull();
  });
});
