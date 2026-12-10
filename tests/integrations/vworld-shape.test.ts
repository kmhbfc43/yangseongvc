import { describe, expect, it } from "vitest";
import { fetchLandCharacteristics } from "@/integrations/vworld";
import { fakeFetch, VW_CHAR } from "./fixtures";

const PNU = "1165010200102750004";

describe("VWorld result-box detection", () => {
  it("reads a result box under an unexpected name", async () => {
    const renamed = { landCharacteristicss: VW_CHAR.landCharacterstics };
    const rows = await fetchLandCharacteristics(PNU, 2025, "k", "d", { fetch: fakeFetch([[/getLandCharacteristics/, renamed]]) });
    expect(rows[0]).toMatchObject({ landCategory: "대", roadSide: "세로(불)" });
  });
  it("names the keys it saw when nothing matches", async () => {
    await expect(
      fetchLandCharacteristics(PNU, 2025, "k", "d", { fetch: fakeFetch([[/getLandCharacteristics/, { foo: 1 }]]) }),
    ).rejects.toMatchObject({ kind: "parse", message: expect.stringContaining("top-level keys: foo") });
  });
});
