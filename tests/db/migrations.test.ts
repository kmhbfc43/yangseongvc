import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Supabase uses the number before the first "_" as the migration's version.
 * Two files with the same number (two agents picking the same next number) make `supabase db push` fail.
 */
describe("migrations", () => {
  const files = readdirSync(join(process.cwd(), "supabase/migrations")).filter((f) => f.endsWith(".sql"));

  it("every file starts with a numeric version", () => {
    for (const f of files) expect(f, f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  it("no two files share a version", () => {
    const seen = new Map<string, string>();
    for (const f of files) {
      const v = f.split("_")[0]!;
      expect(seen.get(v), `${f} has the same version as ${seen.get(v)}`).toBeUndefined();
      seen.set(v, f);
    }
  });
});
