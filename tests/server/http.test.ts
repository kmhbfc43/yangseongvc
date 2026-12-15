import { describe, expect, it, vi } from "vitest";
import { fail } from "@/server/http";
import { SourceError } from "@/integrations/http";

describe("fail() for public-data sources", () => {
  it("names the cause without leaking detail", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = fail(new SourceError("not_configured", "juso", "JUSO_API_KEY missing"));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json).toMatchObject({ ok: false, error: "source_not_configured", source: "juso" });
    expect(JSON.stringify(json)).not.toContain("JUSO_API_KEY missing");
  });
  it("maps network failures to 502", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(fail(new SourceError("network", "juso", "ECONNRESET")).status).toBe(502);
  });
});

describe("database permission refusals", () => {
  it("map to 403 forbidden instead of a server error", async () => {
    const { fail } = await import("@/server/http");
    const res = fail(new Error("permission denied for table cases"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ ok: false, error: "forbidden" });
  });
});
