import { beforeEach, describe, expect, it } from "vitest";

// localStorage 대용 (vitest는 node 환경)
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const { demoApi, passThrough } = await import("@/demo/router");
const { reset, O1 } = await import("@/demo/store");
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("데모 모드 가짜 서버", () => {
  beforeEach(() => { mem.clear(); reset(); });

  it("공공데이터 조회만 실제 서버로, 나머지는 데모 데이터", () => {
    expect(passThrough("/api/address?q=연남동")).toBe(true);
    expect(passThrough("/api/lookup")).toBe(true);
    for (const p of ["/api/me", "/api/admin/overview", "/api/cases", "/api/partner/overview", "/api/my-cases"]) expect(passThrough(p)).toBe(false);
  });

  it("모르는 경로는 실제 서버로 보내지 않고 오류", async () => {
    await expect(demoApi("/api/admin/something-new", "POST", {})).rejects.toThrow(/데모/);
  });

  it("관리자·사무소·민원인 권한을 모두 가진 데모 사용자", async () => {
    const me = (await demoApi("/api/me", "GET", undefined)) as Any;
    expect(me.role).toBe("admin");
    expect(me.offices[0].id).toBe(O1);
  });

  it("배정 → 계약 제안 → 민원인 서명 → 단계 진행이 데모 데이터에서 이어짐", async () => {
    const ov = (await demoApi("/api/admin/overview", "GET", undefined)) as Any;
    const c = ov.cases.find((x: Any) => x.stage === "submitted");
    await demoApi(`/api/admin/cases/${c.id}/assign`, "POST", { officeId: O1 });
    await demoApi(`/api/cases/${c.id}/contract`, "POST", { feeKrw: 2_000_000, scope: "현장조사", termsVersion: "2026-12-v1" });
    await expect(demoApi(`/api/cases/${c.id}/contract/sign`, "POST", { feeSeen: 1 })).rejects.toThrow(/금액/);
    await demoApi(`/api/cases/${c.id}/contract/sign`, "POST", { feeSeen: 2_000_000 });
    await demoApi(`/api/cases/${c.id}/stage`, "POST", { to: "surveying" });
    const d = (await demoApi(`/api/cases/${c.id}`, "GET", undefined)) as Any;
    expect(d.case.stage).toBe("surveying");
    expect(d.log.map((l: Any) => l.action)).toContain("contract_signed");
    await expect(demoApi(`/api/cases/${c.id}/stage`, "POST", { to: "approved" })).rejects.toThrow(/단계/);
  });

  it("자동 배정 설정이면 수임 신청 즉시 배정", async () => {
    await demoApi("/api/admin/settings", "POST", { key: "case_auto_assign", value: true });
    const p = (await demoApi("/api/partner/overview", "GET", undefined)) as Any;
    const call = p.calls.find((x: Any) => !x.my_application_id);
    const r = (await demoApi("/api/partner/apply", "POST", { caseId: call.case_id, officeId: O1 })) as Any;
    expect(r.assigned).toBe(true);
  });

  it("데모에서 상담 신청하면 데모 '내 접수'에 생김", async () => {
    const r = (await demoApi("/api/cases", "POST", { address: "서울특별시 마포구 예시로 99", ownerName: "시연", ownerPhone: "010-1111-2222", violationSummary: "옥탑" })) as Any;
    const my = (await demoApi("/api/my-cases", "GET", undefined)) as Any;
    expect(my.accountCases.some((c: Any) => c.caseNo === r.caseNo)).toBe(true);
  });
});
