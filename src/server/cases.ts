import type { z } from "zod";
import { checkEligibility, estimateCase, RULES_VERSION } from "@/domain";
import type { Supabase } from "@/lib/supabase/server";
import { unwrap } from "./http";
import { addCaseToken, readCaseTokens, tokenFor } from "./citizenCookie";
import { CONSENT_VERSION } from "@/consent";
import { integrationEnv } from "./config";
import { landPriceFor } from "./landPrice";
import type {
  ContractSchema, EligibilitySchema, EstimateSchema, PlanSchema, StageSchema, SubmitCaseSchema, SurveySchema,
} from "./schemas";

/** 오늘 날짜 (Asia/Seoul) YYYY-MM-DD */
function kstToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/**
 * 민원인 접수. 로그인했으면 계정으로, 아니면 쿠키 토큰으로 (2026-12-15 운영 결정).
 * Returns the new case id and number.
 */
export async function submitCase(sb: Supabase, i: z.infer<typeof SubmitCaseSchema>): Promise<{ id: string; caseNo: string | null; via: "account" | "cookie" }> {
  const user = (await sb.auth.getUser()).data.user;
  const args = {
    p_address: i.address,
    p_sido: i.sido ?? i.parcel?.sidoName ?? null,
    p_sigungu: i.sigungu ?? i.parcel?.sigunguName ?? null,
    p_building_type: i.buildingType ?? null,
    p_violation_summary: i.violationSummary,
    p_est_violation_area: i.estViolationArea ?? null,
    p_completed_by_cutoff: i.completedByCutoff,
    p_intake: {
      note: i.note ?? null,
      // 어떤 문구에 동의했는지 기록 (src/consent.ts)
      consentVersion: CONSENT_VERSION,
      ...(i.parcel ? { parcel: i.parcel } : {}),
      // 자가진단: 입력값과 서버 재계산 결과를 함께 보관 (민원인이 본 금액을 건축사가 그대로 확인)
      ...(i.selfCheck && (i.selfCheck.eligibility || i.selfCheck.estimate)
        ? { selfCheck: { input: i.selfCheck, result: previewEstimate(i.selfCheck), rulesVersion: RULES_VERSION, at: new Date().toISOString() } }
        : {}),
    },
    p_owner_name: i.ownerName,
    p_owner_phone: i.ownerPhone,
    p_consent_privacy: i.consentPrivacy,
    p_consent_third_party: i.consentThirdParty,
  };
  if (!user) {
    const rows = unwrap(await sb.rpc("submit_case_anon", args)) as { case_id: string; case_no: string; access_token: string }[];
    const r = rows[0];
    if (!r) throw new Error("server_error");
    await addCaseToken({ id: r.case_id, no: r.case_no, t: r.access_token });
    return { id: r.case_id, caseNo: r.case_no, via: "cookie" };
  }
  const id = unwrap(await sb.rpc("submit_case", args)) as string;
  return { id, caseNo: null, via: "account" };
}

/** 민원인 화면에 보여 줄 사건 한 건 (쿠키 사건·계정 사건 공통 형태). 연락처·내부 메모는 포함하지 않음 */
export interface CitizenCase {
  id: string; caseNo: string; stage: string; address: string; buildingType: string | null;
  officeName: string | null; officePhone: string | null;
  contractFee: number | null; contractScope: string | null; architectSigned: boolean; citizenSigned: boolean;
  filedAt: string | null; locked: boolean; createdAt: string; via: "cookie" | "account";
  /** 건축사 현장조사 기준 예상 부담금 (저장된 경우) */
  estimateTotal: number | null;
  /** 계약 전 보수 조정 요청 내역 (회차 순) */
  feeRequests: FeeRequest[];
}

/** 계약 전 보수 조정 요청 한 회차 */
export interface FeeRequest {
  round: number; proposed_fee_krw: number; requested_fee_krw: number | null; reason: string | null;
  status: "open" | "answered" | "closed"; created_at: string; answered_at: string | null;
  answer_fee_krw: number | null; answer_note: string | null;
}
export const FEE_REQUEST_COLS = "round, proposed_fee_krw, requested_fee_krw, reason, status, created_at, answered_at, answer_fee_krw, answer_note";

/** 쿠키로 접수한 사건 + 로그인 계정의 사건 */
export async function listCitizenCases(sb: Supabase) {
  const tokens = (await readCaseTokens()).map((x) => x.t);
  type CookieRow = {
    case_id: string; case_no: string; stage: string; address: string; building_type: string | null;
    office_name: string | null; office_phone: string | null; contract_fee: number | null; contract_scope: string | null;
    architect_signed: boolean; citizen_signed: boolean; filed_at: string | null; locked: boolean; created_at: string;
    estimate: { total?: number } | null;
  };
  const cookieRows = tokens.length ? (unwrap(await sb.rpc("get_cases_by_tokens", { p_tokens: tokens })) as CookieRow[]) : [];
  const viaCookie: CitizenCase[] = cookieRows.map((r) => ({
    id: r.case_id, caseNo: r.case_no, stage: r.stage, address: r.address, buildingType: r.building_type,
    officeName: r.office_name, officePhone: r.office_phone, contractFee: r.contract_fee, contractScope: r.contract_scope,
    architectSigned: r.architect_signed, citizenSigned: r.citizen_signed, filedAt: r.filed_at, locked: r.locked,
    createdAt: r.created_at, via: "cookie", estimateTotal: typeof r.estimate?.total === "number" ? r.estimate.total : null, feeRequests: [],
  }));
  if (viaCookie.some((c) => c.architectSigned)) {
    const reqs = unwrap(await sb.rpc("get_fee_requests_by_tokens", { p_tokens: tokens })) as (FeeRequest & { case_id: string })[];
    for (const c of viaCookie) c.feeRequests = reqs.filter((r) => r.case_id === c.id).map(({ case_id: _c, ...r }) => r);
  }

  const user = (await sb.auth.getUser()).data.user;
  let viaAccount: CitizenCase[] = [];
  if (user) {
    type AccRow = {
      id: string; case_no: string; stage: string; address: string; building_type: string | null; filed_at: string | null;
      locked: boolean; created_at: string; estimate: { total?: number } | null; offices: { name: string; phone: string | null } | null;
      contracts: { fee_krw: number; scope: string; architect_signed_at: string | null; citizen_signed_at: string | null } | null;
    };
    const rows = unwrap(
      await sb.from("cases")
        .select("id, case_no, stage, address, building_type, filed_at, locked, created_at, estimate, offices(name, phone), contracts(fee_krw, scope, architect_signed_at, citizen_signed_at)")
        .eq("applicant_id", user.id)
        .order("created_at", { ascending: false }),
    ) as unknown as AccRow[];
    const seen = new Set(viaCookie.map((c) => c.id));
    viaAccount = rows.filter((r) => !seen.has(r.id)).map((r) => ({
      id: r.id, caseNo: r.case_no, stage: r.stage, address: r.address, buildingType: r.building_type,
      officeName: r.offices?.name ?? null, officePhone: r.offices?.phone ?? null,
      contractFee: r.contracts?.fee_krw ?? null, contractScope: r.contracts?.scope ?? null,
      architectSigned: !!r.contracts?.architect_signed_at, citizenSigned: !!r.contracts?.citizen_signed_at,
      filedAt: r.filed_at, locked: r.locked, createdAt: r.created_at, via: "account",
      estimateTotal: typeof r.estimate?.total === "number" ? r.estimate.total : null, feeRequests: [],
    }));
    const signedIds = viaAccount.filter((c) => c.architectSigned).map((c) => c.id);
    if (signedIds.length) {
      const reqs = unwrap(await sb.from("fee_change_requests").select(`case_id, ${FEE_REQUEST_COLS}`).in("case_id", signedIds).order("round")) as unknown as (FeeRequest & { case_id: string })[];
      for (const c of viaAccount) c.feeRequests = reqs.filter((r) => r.case_id === c.id).map(({ case_id: _c, ...r }) => r);
    }
  }
  const settings = unwrap(await sb.rpc("public_settings")) as { link_anonymous_cases_on_login: boolean };
  const unlinkedCookie = user ? cookieRows.length : 0;
  return {
    signedIn: !!user,
    cookieCases: viaCookie,
    accountCases: viaAccount,
    canLinkCookieCases: !!user && settings.link_anonymous_cases_on_login && unlinkedCookie > 0,
  };
}

export async function withdrawCase(sb: Supabase, caseId: string) {
  const t = await tokenFor(caseId);
  if (t) { unwrap(await sb.rpc("withdraw_case_by_token", { p_case: caseId, p_token: t })); return; }
  unwrap(await sb.rpc("transition_case", { p_case: caseId, p_to: "withdrawn", p_note: null, p_filed_at: null }));
}

export async function linkCookieCases(sb: Supabase) {
  const tokens = (await readCaseTokens()).map((x) => x.t);
  return unwrap(await sb.rpc("link_cases_to_me", { p_tokens: tokens })) as number;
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
  const row = unwrap(await sb.from("cases").select("*").eq("id", id).maybeSingle());
  if (!row) throw new Error("not_found");
  // 토큰 해시는 역산이 안 되지만, 화면에 보낼 이유도 없으므로 응답에서 뺌
  const { access_token_hash: _hash, ...c } = row as Record<string, unknown>;
  const [contact, contract, files, log, feeRequests] = await Promise.all([
    sb.from("case_contacts").select("*").eq("case_id", id).maybeSingle(),
    sb.from("contracts").select("*").eq("case_id", id).maybeSingle(),
    sb.from("case_files").select("*").eq("case_id", id).order("created_at"),
    sb.from("audit_log").select("at, action, detail").eq("case_id", id).order("id", { ascending: false }).limit(50),
    sb.from("fee_change_requests").select(FEE_REQUEST_COLS).eq("case_id", id).order("round"),
  ]);
  return { case: c, contact: contact.data, contract: contract.data, files: files.data ?? [], log: log.data ?? [], feeRequests: (feeRequests.data ?? []) as unknown as FeeRequest[] };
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
export async function saveSurvey(sb: Supabase, caseId: string, i: z.infer<typeof SurveySchema>, deps: { landPrice?: typeof landPriceFor } = {}) {
  const eligibility = checkEligibility(i.eligibility);
  // 기준일: 입력값 → 사건의 신고일 → 오늘(한국 시간). 시가표준액 적용 연도를 정함 (건축사 검토 B6)
  let asOfDate = i.estimate?.asOfDate ?? null;
  const sv = i.estimate?.stdValue;
  const needLand = sv?.mode === "computed" && !(sv.landPricePerSqm && sv.landPricePerSqm > 0) && sv.overrides?.location == null;
  let pnu: string | null = null;
  if (i.estimate && (!asOfDate || needLand)) {
    const row = await sb.from("cases").select("filed_at, pnu").eq("id", caseId).maybeSingle();
    asOfDate ??= (row.data?.filed_at as string | null) ?? kstToday();
    pnu = (row.data?.pnu as string | null) ?? null;
  }
  let estimateInput = i.estimate ? { ...i.estimate, asOfDate } : null;
  // 공시지가 칸이 비어 있으면 필지의 개별공시지가로 위치지수를 정함 (대표 건축사 요청 2026-12-19)
  if (estimateInput && needLand && pnu && estimateInput.stdValue.mode === "computed") {
    const lp = await (deps.landPrice ?? landPriceFor)(pnu, asOfDate, integrationEnv());
    if (lp) estimateInput = { ...estimateInput, stdValue: { ...estimateInput.stdValue, landPricePerSqm: lp.pricePerSqm, landPriceYear: lp.year } };
  }
  const estimate = estimateInput ? estimateCase(estimateInput) : null;
  const patch: Record<string, unknown> = {
    eligibility: { input: i.eligibility, result: eligibility, rulesVersion: RULES_VERSION },
    building_type: i.eligibility.buildingType,
    rules_version: RULES_VERSION,
  };
  // building 안의 다른 값(예비 양성화 내역 plan 등)은 그대로 두고 덮어씀
  if (i.building) patch.building = { ...(await currentBuilding(sb, caseId)), ...i.building };
  if (estimateInput) {
    patch.estimate_inputs = estimateInput;
    patch.estimate = estimate;
    patch.est_violation_area = estimateInput.items.reduce((s, x) => s + x.areaSqm, 0);
  }
  const rows = unwrap(await sb.from("cases").update(patch).eq("id", caseId).select("id"));
  if (!rows || rows.length === 0) throw new Error("forbidden"); // RLS filtered it out (not yours / locked / wrong stage)
  return { eligibility, estimate };
}

async function currentBuilding(sb: Supabase, caseId: string): Promise<Record<string, unknown>> {
  const row = unwrap(await sb.from("cases").select("building").eq("id", caseId).maybeSingle()) as { building: Record<string, unknown> | null } | null;
  return row?.building ?? {};
}

/**
 * 변경 후 양성화 내역 (현장조사 전 예비 입력). 금액은 계산하지 않음 — 현장조사 저장 때 서버가 계산.
 * 현장조사를 처음 열면 이 내역으로 위반 항목을 채우고, 실측 뒤에는 현장조사 값이 기준이 됨.
 */
export async function savePlan(sb: Supabase, caseId: string, i: z.infer<typeof PlanSchema>) {
  const plan = { items: i.items, updatedAt: new Date().toISOString() };
  const building = { ...(await currentBuilding(sb, caseId)), plan };
  const rows = unwrap(await sb.from("cases").update({ building }).eq("id", caseId).select("id"));
  if (!rows || rows.length === 0) throw new Error("forbidden");
  return plan;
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

/** 소유자: 계약 전 보수 조정 요청 (쿠키 접수면 토큰으로) */
export async function requestFeeChange(sb: Supabase, caseId: string, i: { feeKrw?: number | null; reason?: string }) {
  const t = await tokenFor(caseId);
  if (t) return unwrap(await sb.rpc("request_fee_change_by_token", { p_case: caseId, p_token: t, p_fee: i.feeKrw ?? null, p_reason: i.reason ?? null }));
  return unwrap(await sb.rpc("request_fee_change", { p_case: caseId, p_fee: i.feeKrw ?? null, p_reason: i.reason ?? null }));
}

/** 건축사: 조정 요청에 답 (newFeeKrw 없으면 현재 금액 유지) */
export async function answerFeeRequest(sb: Supabase, caseId: string, i: { newFeeKrw?: number | null; note?: string }) {
  unwrap(await sb.rpc("answer_fee_request", { p_case: caseId, p_new_fee: i.newFeeKrw ?? null, p_note: i.note ?? null }));
}

export async function signContract(sb: Supabase, caseId: string, feeSeen: number) {
  const t = await tokenFor(caseId);
  if (t) { unwrap(await sb.rpc("sign_contract_by_token", { p_case: caseId, p_token: t, p_fee_seen: feeSeen })); return; }
  unwrap(await sb.rpc("sign_contract", { p_case: caseId, p_fee_seen: feeSeen }));
}

export async function transition(sb: Supabase, caseId: string, i: z.infer<typeof StageSchema>) {
  return unwrap(
    await sb.rpc("transition_case", { p_case: caseId, p_to: i.to, p_note: i.note ?? null, p_filed_at: i.filedAt ?? null }),
  );
}
