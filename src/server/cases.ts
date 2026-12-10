import type { z } from "zod";
import { checkEligibility, estimateCase, RULES_VERSION } from "@/domain";
import type { Supabase } from "@/lib/supabase/server";
import { unwrap } from "./http";
import type {
  ContractSchema, EligibilitySchema, EstimateSchema, StageSchema, SubmitCaseSchema, SurveySchema,
} from "./schemas";

/** 오늘 날짜 (Asia/Seoul) YYYY-MM-DD */
function kstToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/** 민원인 접수 — returns new case id */
export async function submitCase(sb: Supabase, i: z.infer<typeof SubmitCaseSchema>) {
  return unwrap(
    await sb.rpc("submit_case", {
      p_address: i.address,
      p_sido: i.sido ?? i.parcel?.sidoName ?? null,
      p_sigungu: i.sigungu ?? i.parcel?.sigunguName ?? null,
      p_building_type: i.buildingType ?? null,
      p_violation_summary: i.violationSummary,
      p_est_violation_area: i.estViolationArea ?? null,
      p_completed_by_cutoff: i.completedByCutoff,
      p_intake: { note: i.note ?? null, ...(i.parcel ? { parcel: i.parcel } : {}) },
      p_owner_name: i.ownerName,
      p_owner_phone: i.ownerPhone,
      p_consent_privacy: i.consentPrivacy,
      p_consent_third_party: i.consentThirdParty,
    }),
  ) as string;
}

export async function listMyCases(sb: Supabase) {
  return unwrap(
    await sb
      .from("cases")
      .select("id, case_no, stage, address, building_type, est_violation_area, estimate, eligibility, office_id, created_at, updated_at")
      .order("created_at", { ascending: false }),
  );
}

export async function getCase(sb: Supabase, id: string) {
  const c = unwrap(await sb.from("cases").select("*").eq("id", id).maybeSingle());
  if (!c) throw new Error("not_found");
  const [contact, contract, files, log] = await Promise.all([
    sb.from("case_contacts").select("*").eq("case_id", id).maybeSingle(),
    sb.from("contracts").select("*").eq("case_id", id).maybeSingle(),
    sb.from("case_files").select("*").eq("case_id", id).order("created_at"),
    sb.from("audit_log").select("at, action, detail").eq("case_id", id).order("id", { ascending: false }).limit(50),
  ]);
  return { case: c, contact: contact.data, contract: contract.data, files: files.data ?? [], log: log.data ?? [] };
}

export async function listOpenCalls(sb: Supabase) {
  return unwrap(await sb.rpc("list_open_calls"));
}

export async function claimCase(sb: Supabase, caseId: string, officeId: string) {
  return unwrap(await sb.rpc("claim_case", { p_case: caseId, p_office: officeId }));
}

export async function releaseCase(sb: Supabase, caseId: string) {
  unwrap(await sb.rpc("release_case", { p_case: caseId }));
}

/**
 * 건축사 현장조사 저장. Eligibility and the fee estimate are always recomputed here on the
 * server from the raw inputs — the client never sends computed money figures.
 */
export async function saveSurvey(sb: Supabase, caseId: string, i: z.infer<typeof SurveySchema>) {
  const eligibility = checkEligibility(i.eligibility);
  // 기준일: 입력값 → 사건의 신고일 → 오늘(한국 시간). 시가표준액 적용 연도를 정함 (건축사 검토 B6)
  let asOfDate = i.estimate?.asOfDate ?? null;
  if (i.estimate && !asOfDate) {
    const row = await sb.from("cases").select("filed_at").eq("id", caseId).maybeSingle();
    asOfDate = (row.data?.filed_at as string | null) ?? kstToday();
  }
  const estimateInput = i.estimate ? { ...i.estimate, asOfDate } : null;
  const estimate = estimateInput ? estimateCase(estimateInput) : null;
  const patch: Record<string, unknown> = {
    eligibility: { input: i.eligibility, result: eligibility, rulesVersion: RULES_VERSION },
    building_type: i.eligibility.buildingType,
    rules_version: RULES_VERSION,
  };
  if (i.building) patch.building = i.building;
  if (estimateInput) {
    patch.estimate_inputs = estimateInput;
    patch.estimate = estimate;
    patch.est_violation_area = estimateInput.items.reduce((s, x) => s + x.areaSqm, 0);
  }
  const rows = unwrap(await sb.from("cases").update(patch).eq("id", caseId).select("id"));
  if (!rows || rows.length === 0) throw new Error("forbidden"); // RLS filtered it out (not yours / locked / wrong stage)
  return { eligibility, estimate };
}

/** Stateless estimate — nothing stored. Used by the citizen pre-check and the architect calculator preview. */
export function previewEstimate(i: { eligibility?: z.infer<typeof EligibilitySchema>; estimate?: z.infer<typeof EstimateSchema> }) {
  return {
    eligibility: i.eligibility ? checkEligibility(i.eligibility) : null,
    estimate: i.estimate ? estimateCase({ ...i.estimate, asOfDate: i.estimate.asOfDate ?? kstToday() }) : null,
  };
}

export async function proposeContract(sb: Supabase, caseId: string, i: z.infer<typeof ContractSchema>) {
  unwrap(await sb.rpc("propose_contract", { p_case: caseId, p_fee: i.feeKrw, p_scope: i.scope, p_terms_version: i.termsVersion }));
}

export async function signContract(sb: Supabase, caseId: string, feeSeen: number) {
  unwrap(await sb.rpc("sign_contract", { p_case: caseId, p_fee_seen: feeSeen }));
}

export async function transition(sb: Supabase, caseId: string, i: z.infer<typeof StageSchema>) {
  return unwrap(
    await sb.rpc("transition_case", { p_case: caseId, p_to: i.to, p_note: i.note ?? null, p_filed_at: i.filedAt ?? null }),
  );
}
