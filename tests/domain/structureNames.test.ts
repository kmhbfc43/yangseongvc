import { describe, expect, it } from "vitest";
import { buildingStructureName, STRUCTURES, structureFromRegister, taxStructureOptions } from "@/domain";

describe("구조 이름: 과세(별표 4) ↔ 건축(건축물대장)", () => {
  it("과세 분류 → 서류에 적는 건축 구조 이름 (대표 건축사 예시)", () => {
    expect(buildingStructureName("panel")).toBe("경량철골구조"); // 조립식판넬
    expect(buildingStructureName("pipe")).toBe("강파이프구조"); // 파이프구조
    expect(buildingStructureName("brick")).toBe("벽돌구조"); // 연와조
    expect(buildingStructureName("timber_frame")).toBe("일반목구조"); // 목구조
    expect(buildingStructureName("container")).toBe("경량철골구조"); // 컨테이너
    expect(buildingStructureName("steel_house")).toBe("경량철골구조"); // 스틸하우스
    // 이름이 같은 것
    expect(buildingStructureName("src")).toBe("철골철근콘크리트구조");
    expect(buildingStructureName("rc")).toBe("철근콘크리트구조");
    expect(buildingStructureName("steel")).toBe("일반철골구조");
    expect(buildingStructureName("light_steel")).toBe("경량철골구조");
  });
  it("건축 이름 → 과세 후보 (여럿이면 건축사가 고름, 지수 높은 순)", () => {
    expect(taxStructureOptions("경량철골구조")).toEqual(["steel_house", "light_steel", "panel", "container"]);
    expect(taxStructureOptions("철골철근콘크리트구조")).toEqual(["src"]);
    expect(taxStructureOptions("철근콘크리트구조")).toEqual(["rc", "rahmen_stone_pc"]);
    expect(taxStructureOptions("일반목구조")).toEqual(["timber_frame", "wood"]);
    expect(taxStructureOptions("강파이프구조")).toEqual(["pipe"]);
    expect(taxStructureOptions("")).toEqual([]);
  });
  it("대장 구조 → 기본 과세 분류", () => {
    expect(structureFromRegister("경량철골구조")).toBe("light_steel");
    expect(structureFromRegister("조립식판넬")).toBe("panel");
    expect(structureFromRegister("스틸하우스")).toBe("steel_house");
    expect(structureFromRegister("프리케스트콘크리트구조")).toBe("pc");
    expect(structureFromRegister("석구조")).toBe("stone");
    expect(structureFromRegister("통나무구조")).toBe("log");
    expect(structureFromRegister("강파이프구조")).toBe("pipe");
  });
  it("나눈 분류는 같은 지수·내용연수 (계산 결과 변화 없음)", () => {
    for (const k of ["rahmen_stone_pc", "stone", "pc"] as const) expect([STRUCTURES[k].index, STRUCTURES[k].life]).toEqual([1.0, 30]);
    expect([STRUCTURES.steel_house.index, STRUCTURES.steel_house.life]).toEqual([STRUCTURES.steel.index, STRUCTURES.steel.life]);
  });
});
