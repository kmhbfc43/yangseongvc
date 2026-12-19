import { describe, expect, it } from "vitest";
import { nodeItems, QNA, QNA_BY_ID, QNA_TREE, qnaPath, searchQna } from "@/content/qna";

describe("질의응답 콘텐츠 검사 (새 질문을 넣으면 여기서 걸러짐)", () => {
  it("id는 겹치지 않고 주소에 쓸 수 있는 영문", () => {
    const ids = QNA.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it("모든 질문이 트리에 딱 한 번", () => {
    const inTree = QNA_TREE.flatMap(nodeItems);
    expect(new Set(inTree).size).toBe(inTree.length);
    expect([...inTree].sort()).toEqual(QNA.map((x) => x.id).sort());
  });
  it("관련 질문은 있는 질문이고 자기 자신이 아님", () => {
    for (const x of QNA) for (const r of x.related ?? []) { expect(QNA_BY_ID[r], `${x.id} → ${r}`).toBeTruthy(); expect(r).not.toBe(x.id); }
  });
  it("결론·본문·출처·검색어가 비어 있지 않고, 결론은 검색 결과 설명 길이 안쪽", () => {
    for (const x of QNA) {
      expect(x.short.length, x.id).toBeLessThanOrEqual(110);
      expect(x.body.length, x.id).toBeGreaterThan(0);
      expect(x.sources.length, x.id).toBeGreaterThan(0);
      expect(x.keywords.length, x.id).toBeGreaterThan(0);
      expect(x.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const s of x.sources) if (s.url) expect(s.url).toMatch(/^https:\/\//);
    }
  });
  it("트리 경로: 대분류 → 중분류", () => {
    expect(qnaPath("moa-town").map((n) => n.id)).toEqual(["eligibility", "area"]);
    expect(qnaPath("blind-lot").map((n) => n.id)).toEqual(["road"]);
  });
  it("검색: 띄어쓰기 무시, 검색어(동의어)로도 찾음", () => {
    expect(searchQna("모아 타운")[0]?.id).toBe("moa-town");
    expect(searchQna("그린벨트")[0]?.id).toBe("greenbelt-repair");
    expect(searchQna("주차장 쪼개기")[0]?.id).toBe("partition-parking");
    expect(searchQna("맹지").map((x) => x.id)).toContain("blind-lot");
    expect(searchQna("")).toEqual([]);
  });
});
