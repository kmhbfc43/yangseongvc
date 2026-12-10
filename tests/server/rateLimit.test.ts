import { describe, expect, it } from "vitest";
import { allow } from "@/server/rateLimit";

describe("allow()", () => {
  it("lets max requests through per window, then blocks, then resets", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(allow("t:a", 3, 1000, t0 + i)).toBe(true);
    expect(allow("t:a", 3, 1000, t0 + 10)).toBe(false);
    expect(allow("t:b", 3, 1000, t0 + 10)).toBe(true);
    expect(allow("t:a", 3, 1000, t0 + 1000)).toBe(true);
  });
});
