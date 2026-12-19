import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { docProgress, docRows, FILE_KINDS, SUBMISSION_DOCS, type DocFacts } from "@/domain/submissionDocs";

const f: DocFacts = { applicantOwnsLand: true, byAgent: true, parkingRequired: false, collective: false, finePending: false };

describe("제출서류 목록", () => {
  it("신고 가~카 11종, 사용승인 가~마 5종", () => {
    expect(SUBMISSION_DOCS.filter((d) => d.stage === "report").map((d) => d.mark).join("")).toBe("가나다라마바사아자차카");
    expect(SUBMISSION_DOCS.filter((d) => d.stage === "approval").map((d) => d.mark).join("")).toBe("가나다라마");
  });

  it("사건에 따라 필수·해당 시·해당 없음", () => {
    const need = (key: string, x: DocFacts) => SUBMISSION_DOCS.find((d) => d.key === key)!.need(x);
    expect(need("land_right", f)).toBe("no");
    expect(need("land_right", { ...f, applicantOwnsLand: false })).toBe("required");
    expect(need("parking_plan", f)).toBe("no");
    expect(need("parking_plan", { ...f, parkingRequired: true })).toBe("maybe");
    expect(need("unit_share_consent", { ...f, collective: true })).toBe("maybe");
    expect(need("attorney", { ...f, byAgent: false })).toBe("no");
  });

  it("올린 파일로 갖춤 여부를 셈 — 설계도서는 세 종류가 다 있어야 함", () => {
    const files = [{ kind: "site_map", file_name: "a" }, { kind: "floor_plan", file_name: "b" }, { kind: "survey_form", file_name: "c" }];
    const rows = docRows("report", f, files);
    expect(rows.find((r) => r.doc.key === "drawings")!.files).toHaveLength(2);
    expect(docProgress("report", f, files).done).toBe(1); // 현장조사서만
    expect(docProgress("report", f, [...files, { kind: "section_plan", file_name: "d" }]).done).toBe(2);
  });

  it("파일 종류가 DB enum(file_kind)과 같음", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir).filter((x) => x.endsWith(".sql")).map((x) => readFileSync(join(dir, x), "utf8")).join("\n");
    const inDb = new Set([...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
    for (const k of Object.keys(FILE_KINDS)) expect(inDb, k).toContain(k);
    for (const d of SUBMISSION_DOCS) for (const k of d.kinds) expect(Object.keys(FILE_KINDS)).toContain(k);
  });
});
