/**
 * First-live-run check for the public data APIs.
 *
 *   DATA_GO_KR_KEY=… JUSO_API_KEY=… VWORLD_API_KEY=… VWORLD_DOMAIN=… \
 *     npx tsx scripts/probe-apis.ts "서울특별시 마포구 연남로5길 24"
 *     npx tsx scripts/probe-apis.ts --parcel tests/fixtures/live/parcel.json   (skip address search)
 * Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node's fetch ignores HTTPS_PROXY otherwise).
 *
 * 1. searches the address and picks the first match
 * 2. calls every operation we use, saves the RAW response to tests/fixtures/live/<op>.json
 * 3. prints which expected field names were missing (→ fix the pick() lists) and any
 *    new fields we are not reading yet
 * 4. runs the full pipeline and prints the prefill result
 *
 * Contains public data only (no personal data). Commit the fixtures so tests use real shapes.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HUB_OPERATIONS } from "../src/integrations/buildingHub";
import { qs } from "../src/integrations/http";
import { integrationEnv } from "../src/server/config";
import { findAddress, lookupParcel } from "../src/server/lookup";
import type { Parcel } from "../src/integrations/juso";

const EXPECTED: Record<string, string[]> = {
  title: ["mgmBldrgstPk", "dongNm", "mainAtchGbCdNm", "regstrGbCdNm", "mainPurpsCdNm", "etcPurps", "strctCdNm", "platArea", "archArea", "bcRat", "vlRat", "totArea", "grndFlrCnt", "ugrndFlrCnt", "hhldCnt", "fmlyCnt", "hoCnt", "useAprDay", "pmsDay", "stcnsDay", "platPlc", "newPlatPlc"],
  recap: ["mgmBldrgstPk", "mainPurpsCdNm", "platArea", "totArea", "hhldCnt"],
  floors: ["dongNm", "flrGbCdNm", "flrNo", "flrNoNm", "mainPurpsCdNm", "etcPurps", "strctCdNm", "area"],
  exposArea: ["dongNm", "hoNm", "flrGbCdNm", "flrNo", "exposPubuseGbCdNm", "mainPurpsCdNm", "etcPurps", "area"],
  zones: ["jijiguGbCdNm", "jijiguCdNm", "etcJijigu", "reprYn"],
  landUse: ["prposAreaDstrcCodeNm", "prposAreaDstrcCode", "cnflcAtNm"],
  landPrice: ["stdrYear", "stdrMt", "pblntfPclnd"],
  landChar: ["lndcgrCodeNm", "lndpclAr", "roadSideCodeNm", "ladUseSittnNm", "stdrYear"],
};

const outDir = join(process.cwd(), "tests/fixtures/live");
mkdirSync(outDir, { recursive: true });

function firstItem(json: unknown): Record<string, unknown> | null {
  const j = json as Record<string, any>;
  const hub = j?.response?.body?.items?.item;
  if (hub) return Array.isArray(hub) ? hub[0] : hub;
  for (const k of Object.keys(j ?? {})) {
    const f = j[k]?.field;
    if (f) return Array.isArray(f) ? f[0] : f;
  }
  return null;
}

function report(op: string, json: unknown) {
  const item = firstItem(json);
  if (!item) return console.log(`  ${op}: no item (empty result or error) — see ${op}.json`);
  const keys = Object.keys(item);
  const missing = EXPECTED[op]!.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !EXPECTED[op]!.includes(k));
  console.log(`  ${op}: ${missing.length ? `MISSING ${missing.join(", ")}` : "all expected fields present"}`);
  if (extra.length) console.log(`     unread fields: ${extra.join(", ")}`);
}

async function raw(op: string, url: string) {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" } });
  } catch (e) {
    return console.log(`  ${op}: request failed — ${(e as Error).cause ?? (e as Error).message}`);
  }
  const text = await res.text();
  writeFileSync(join(outDir, `${op}.json`), text);
  try { report(op, JSON.parse(text)); } catch { console.log(`  ${op}: non-JSON response (HTTP ${res.status}) — see ${op}.json`); }
}

async function main() {
  const address = process.argv[2];
  if (!address) throw new Error('usage: npx tsx scripts/probe-apis.ts "<address>"');
  const env = integrationEnv();
  console.log("keys:", Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v ? "set" : "MISSING"])));

  // --parcel <file.json>: skip the address search (e.g. when only the registry hosts are reachable)
  let parcel: Parcel;
  if (address === "--parcel") {
    parcel = JSON.parse(readFileSync(process.argv[3]!, "utf8")) as Parcel;
  } else {
    const found = await findAddress(address, env);
    if (!found.length) throw new Error("address not found");
    parcel = found[0]!.parcel;
  }
  console.log("parcel:", parcel);
  writeFileSync(join(outDir, "parcel.json"), JSON.stringify(parcel, null, 2));

  console.log("\nraw responses → tests/fixtures/live/");
  for (const [op, name] of Object.entries(HUB_OPERATIONS)) {
    await raw(op, `https://apis.data.go.kr/1613000/BldRgstHubService/${name}?${qs({
      serviceKey: env.DATA_GO_KR_KEY, sigunguCd: parcel.sigunguCd, bjdongCd: parcel.bjdongCd, platGbCd: parcel.platGbCd,
      bun: parcel.bun, ji: parcel.ji, numOfRows: 100, pageNo: 1, _type: "json",
    })}`);
  }
  const year = new Date().getFullYear();
  const v = (op: string, extra: Record<string, string | number> = {}) =>
    `https://api.vworld.kr/ned/data/${op}?${qs({ key: env.VWORLD_API_KEY, domain: env.VWORLD_DOMAIN, pnu: parcel.pnu, format: "json", numOfRows: 100, pageNo: 1, ...extra })}`;
  await raw("landUse", v("getLandUseAttr"));
  await raw("landPrice", v("getIndvdLandPriceAttr", { stdrYear: year - 1 }));
  await raw("landChar", v("getLandCharacteristics", { stdrYear: year - 1 }));

  console.log("\nfull pipeline:");
  const { profile, prefill } = await lookupParcel(parcel, env);
  console.log("sources:", profile.sources);
  console.log(JSON.stringify(prefill, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
