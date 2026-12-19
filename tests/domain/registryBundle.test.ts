import { describe, expect, it } from "vitest";
import { prefillFromRegistry, registryBundle, type RegistryProfile } from "@/domain";

const parcel = { sigunguCd: "28710", bjdongCd: "25021", platGbCd: "0", bun: "0123", ji: "0004", pnu: "2871025021101230004", jibunAddr: "인천광역시 강화군 예시리 123-4", roadAddr: "", sidoName: "인천광역시", sigunguName: "강화군", bdMgtSn: null } as RegistryProfile["parcel"];
const at = "2026-12-19T01:00:00Z";
const base = (o: Partial<RegistryProfile> = {}): RegistryProfile => ({
  parcel, fetchedAt: at, sources: {}, titles: [], recap: [], floors: [], exposAreas: [], hubZones: [], landUse: [], landPrices: [], landChar: [], ...o,
});
const bundle = (p: RegistryProfile) => registryBundle(p, prefillFromRegistry(p));
const sec = (p: RegistryProfile, k: string) => bundle(p).sections.find((s) => s.key === k)!;

describe("공공자료 일괄 불러오기 — 다섯 묶음", () => {
  it("묶음 상태: 모두 키 없음 → 조회 안 함, 일부 실패 → 일부만", () => {
    const sk = { status: "skipped" as const, fetchedAt: at };
    expect(bundle(base({ sources: { "vworld.landRegister": sk, "vworld.landChar": sk } })).sections.find((s) => s.key === "land")!.status).toBe("skipped");
    const p = base({ sources: { "vworld.landPrice": { status: "ok", fetchedAt: at }, "vworld.housePrice": { status: "error", error: "http: 500", fetchedAt: at } } });
    const tax = sec(p, "tax");
    expect(tax.status).toBe("partial");
    expect(tax.hints.join()).toMatch(/개별주택가격을 불러오지 못했습니다/);
  });
  it("예전 스냅샷(새 항목 없음)도 오류 없이 정리", () => {
    expect(bundle(base()).sections).toHaveLength(5);
  });
  it("지목이 대가 아니면 확인 요청, 국·공유지도 확인 요청", () => {
    const p = base({ landRegister: [{ landCategory: "전", area: 330, registerKind: "토지대장", ownerKind: "군유지", coOwners: 1, updatedAt: null }] });
    const h = sec(p, "land").hints.join("\n");
    expect(h).toMatch(/지목이 '전'/);
    expect(h).toMatch(/'군유지'/);
  });
  it("건축물대장 대지면적과 토지대장 면적이 다르면 확인 요청", () => {
    const title = { pk: null, dongName: null, isMain: true, registerKind: "general", mainPurpose: "단독주택", etcPurpose: null, structure: "벽돌구조", etcStructure: null, siteArea: 300, buildingArea: 90, bcr: 30, far: 30, totalFloorArea: 90, floorsAbove: 1, floorsBelow: 0, households: null, families: null, units: null, useApprovalDate: "1985-03-02", permitDate: null, startDate: null, jibunAddr: null, roadAddr: null, height: null, seismicDesign: null, seismicCapacity: null, parkingSpaces: null, registerDataDate: null } as RegistryProfile["titles"][number];
    const p = base({ titles: [title], landRegister: [{ landCategory: "대", area: 264.5, registerKind: "토지대장", ownerKind: "개인", coOwners: 1, updatedAt: null }] });
    expect(sec(p, "land").hints.join()).toMatch(/대지면적이 다릅니다: 건축물대장 300㎡, 토지대장 264.5㎡/);
    const b = sec(p, "building");
    expect(b.rows.find((r) => r.label === "허가 · 착공 · 사용승인")?.value).toBe("- · - · 1985.03.02");
  });
  it("지적도 경계 면적이 대장보다 5% 넘게 다르면 확인 요청", () => {
    const p = base({ landChar: [{ landCategory: "대", area: 200, roadSide: null, useSituation: null, year: 2026 }], parcelGeo: { center: [37.7, 126.5], area: 230, jibun: null } });
    expect(sec(p, "spatial").hints.join()).toMatch(/15% 다릅니다/);
  });
  it("맹지는 경고 표시", () => {
    const p = base({ landChar: [{ landCategory: "대", area: 200, roadSide: "맹지", useSituation: null, year: 2026 }] });
    const land = sec(p, "land");
    expect(land.rows.find((r) => r.label === "도로접면")?.warn).toBe(true);
    expect(land.hints.join()).toMatch(/맹지/);
  });
  it("주택 공시가격은 참고용이라는 안내", () => {
    const p = base({ housePrices: [{ year: 2026, month: 1, price: 150_000_000, landArea: null, buildingArea: null }] });
    const tax = sec(p, "tax");
    expect(tax.rows[0]).toMatchObject({ label: "개별주택가격", value: "150,000,000원" });
    expect(tax.notes.join()).toMatch(/참고용/);
    expect(tax.hints).toEqual([]);
  });
  it("실호출에서 본 모양: 같은 세대 공동주택가격 중복 제거, 공유인수 0은 「없음」, 대장 지역지구 이름 중복 제거", () => {
    const apt = (ho: string, price: number) => ({ year: 2026, complex: "예시", dong: null, ho, exclusiveArea: 95.05, price });
    const p = base({
      apartPrices: [apt("201", 2), apt("101", 1), apt("201", 2), apt("101", 1)],
      landRegister: [{ landCategory: "대", area: 100, registerKind: "토지대장", ownerKind: "개인", coOwners: 0, updatedAt: null }],
      hubZones: [{ kind: "지역", name: "일반주거지역", etc: "일반주거지역", representative: true }],
    });
    expect(sec(p, "tax").rows.find((r) => r.label === "공동주택가격")?.value).toBe("2세대 · 1원 ~ 2원\n101 95.05㎡ 1원\n201 95.05㎡ 2원");
    expect(sec(p, "land").rows.find((r) => r.label === "공유인수")?.value).toBe("없음");
    expect(sec(p, "landUse").rows.find((r) => r.label === "대장에 적힌 지역·지구")?.value).toBe("일반주거지역");
  });
});
