import { registryBundle, RULES_VERSION, type Prefill, type RegistryProfile } from "@/domain";
import type { Parcel } from "@/integrations/juso";
import type { Supabase } from "@/lib/supabase/server";
import type { IntegrationEnv } from "./config";
import { unwrap } from "./http";
import { lookupParcel, type LookupOptions } from "./lookup";

/**
 * Pull public registry data for a case and record an immutable snapshot.
 * Runs under the caller's session: RLS decides who may read/insert.
 */
export async function refreshCaseRegistry(sb: Supabase, caseId: string, env: IntegrationEnv, parcelOverride?: Parcel, opts?: LookupOptions) {
  const row = unwrap(await sb.from("cases").select("id, parcel, locked").eq("id", caseId).maybeSingle()) as
    | { id: string; parcel: Parcel | null; locked: boolean }
    | null;
  if (!row) throw new Error("not_found");
  if (row.locked) throw new Error("case_locked");

  if (parcelOverride) {
    const upd = unwrap(await sb.from("cases").update({ parcel: parcelOverride, pnu: parcelOverride.pnu }).eq("id", caseId).select("id"));
    if (!upd || upd.length === 0) throw new Error("forbidden");
  }
  const parcel = parcelOverride ?? row.parcel;
  if (!parcel) throw new Error("parcel_required");

  const { profile, prefill } = await lookupParcel(parcel, env, { extended: true, ...opts });
  const snap = unwrap(
    await sb
      .from("registry_snapshots")
      .insert({
        case_id: caseId,
        pnu: parcel.pnu,
        source_status: profile.sources,
        profile,
        prefill,
        completeness: prefill.completeness,
        rules_version: RULES_VERSION,
      })
      .select("id, fetched_at")
      .single(),
  ) as { id: string; fetched_at: string };
  return { snapshotId: snap.id, fetchedAt: snap.fetched_at, prefill, sources: profile.sources, bundle: registryBundle(profile, prefill) };
}

/** 사건의 가장 최근 스냅샷 (없으면 null). 다시 조회하지 않고 지난번 결과를 보여 줄 때. */
export async function latestCaseRegistry(sb: Supabase, caseId: string) {
  const row = unwrap(
    await sb.from("registry_snapshots").select("id, fetched_at, profile, prefill, source_status")
      .eq("case_id", caseId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
  ) as { id: string; fetched_at: string; profile: RegistryProfile; prefill: Prefill; source_status: RegistryProfile["sources"] } | null;
  if (!row) return null;
  return { snapshotId: row.id, fetchedAt: row.fetched_at, prefill: row.prefill, sources: row.source_status, bundle: registryBundle(row.profile, row.prefill) };
}
