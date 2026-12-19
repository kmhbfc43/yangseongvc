import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { SourceError, type SourceErrorKind } from "@/integrations/http";

/** Database exception codes (raised in SQL functions) → HTTP status + Korean message */
const DB_ERRORS: Record<string, [number, string]> = {
  auth_required: [401, "로그인이 필요합니다."],
  consent_required: [400, "개인정보 수집·이용 및 제3자 제공 동의가 필요합니다."],
  address_required: [400, "대지위치를 입력해 주세요."],
  contact_required: [400, "성명과 연락처를 입력해 주세요."],
  office_not_dispatchable: [403, "승인되고 수임이 허용된 사무소만 가능합니다."],
  too_many_open_claims: [429, "계약 전 수임 건이 10건을 넘었습니다. 기존 건을 계약하거나 반환하세요."],
  already_claimed: [409, "이미 배정된 사건이거나 계약이 끝나 배정을 바꿀 수 없습니다."],
  cannot_release: [409, "계약 전 사건만 반환할 수 있습니다."],
  cannot_propose: [409, "계약을 제안할 수 없는 상태입니다."],
  cannot_sign: [409, "서명할 수 없는 상태입니다."],
  contract_changed: [409, "계약 조건이 변경되었습니다. 다시 확인 후 서명해 주세요."],
  not_found: [404, "사건을 찾을 수 없습니다."],
  forbidden: [403, "권한이 없습니다."],
  case_locked: [423, "관리자에 의해 잠긴 사건입니다."],
  use_dedicated_function: [400, "이 단계는 수임·계약 기능으로만 변경됩니다."],
  transition_not_allowed: [409, "허용되지 않는 단계 변경입니다."],
  filed_at_required: [400, "신고 접수일을 입력해 주세요."],
  outside_filing_window: [400, "신고기간(2026.12.17~2028.06.16) 밖의 날짜입니다."],
  admin_only: [403, "관리자 전용 기능입니다."],
  parcel_required: [400, "먼저 주소 검색으로 대지(지번)를 선택해 주세요."],
  role_change_forbidden: [403, "권한을 변경할 수 없습니다."],
  rate_limited: [429, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."],
  cannot_withdraw: [409, "계약 전 사건만 철회할 수 있습니다."],
  too_many_tokens: [400, "조회할 사건이 너무 많습니다."],
  linking_disabled: [403, "비로그인 접수 사건의 계정 연결 기능이 꺼져 있습니다."],
  setting_unknown: [400, "알 수 없는 설정입니다."],
  office_status_change_forbidden: [403, "사무소 승인 상태는 관리자만 바꿀 수 있습니다."],
  partner_terms_required: [403, "참여 사무소 이용약관에 동의해야 수임 신청을 할 수 있습니다."],
  terms_version_mismatch: [409, "약관이 바뀌었습니다. 새로고침한 뒤 바뀐 약관을 확인해 주세요."],
  too_many_applications: [429, "대기 중인 수임 신청이 30건을 넘었습니다. 일부를 취소한 뒤 다시 신청하세요."],
  cannot_withdraw_application: [409, "이미 처리된 신청입니다."],
  manual_assignment: [409, "지금은 관리자가 배정합니다. 수임 신청을 해 주세요."],
  invite_invalid: [400, "초대 코드가 맞지 않거나 이미 쓰였거나 기한(7일)이 지났습니다."],
  offer_not_pending: [409, "이미 처리되었거나 취소된 배정 요청입니다."],
  offer_expired: [409, "수락 기한이 지난 배정 요청입니다. 관리자에게 다시 요청해 달라고 해 주세요."],
  fee_request_not_allowed: [409, "건축사가 계약을 제안한 뒤, 서명 전에만 보수 조정을 요청할 수 있습니다."],
  fee_request_empty: [400, "희망 금액이나 사유를 적어 주세요."],
  fee_request_open: [409, "이미 보낸 조정 요청에 건축사가 아직 답하지 않았습니다."],
  fee_request_limit: [429, "보수 조정 요청 횟수를 모두 썼습니다. 건축사사무소와 전화로 협의해 주세요."],
  no_open_fee_request: [409, "답할 조정 요청이 없습니다."],
  last_member: [409, "사무소의 마지막 한 명은 나갈 수 없습니다. 탈퇴는 관리자에게 요청하세요."],
  // Postgres refusal for a role with no table access (e.g. a signed-out visitor opening a case)
  "permission denied": [403, "권한이 없습니다. 로그인 상태를 확인해 주세요."],
};

/** Public-data source failures → status + Korean message. Raw detail goes to the server log only. */
const SOURCE_ERRORS: Record<SourceErrorKind, [number, string]> = {
  // 방문자가 보는 문구라 쉬운 말로. 원인(키·지역·도메인)은 서버 로그에서 확인
  not_configured: [503, "지금은 정부 주소·건축물대장 조회를 쓸 수 없습니다. 주소 없이 계속하거나 잠시 후 다시 시도해 주세요."],
  auth: [502, "정부 주소·건축물대장 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."],
  quota: [429, "오늘 조회할 수 있는 횟수를 넘었습니다. 주소 없이 계속하거나 내일 다시 시도해 주세요."],
  timeout: [504, "정부 주소·건축물대장 서비스가 지금 느립니다. 잠시 후 다시 시도해 주세요."],
  network: [502, "정부 주소·건축물대장 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."],
  http: [502, "정부 주소·건축물대장 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."],
  bad_request: [400, "검색어를 찾지 못했습니다. 동 이름과 번지(예: 연남동 373-20)나 도로명(예: 연남로 4)으로 찾아 보세요."],
  no_data: [404, "조회 결과가 없습니다."],
  parse: [502, "정부 주소·건축물대장 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."],
  maintenance: [503, "정부 지도 서비스(국토교통부 브이월드)가 점검 중입니다. 점검이 끝나면 다시 보입니다."],
};

export function ok(data: unknown, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(e: unknown) {
  if (e instanceof SourceError) {
    console.error(e.message);
    const [status, base] = SOURCE_ERRORS[e.kind];
    const message = e.kind === "maintenance" && e.until
      ? `정부 지도 서비스(국토교통부 브이월드)가 점검 중입니다. ${e.until} 이후에 다시 보입니다.`
      : base;
    return NextResponse.json({ ok: false, error: `source_${e.kind}`, source: e.source, message, ...(e.until ? { until: e.until } : {}) }, { status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ ok: false, error: "invalid_input", issues: e.issues }, { status: 400 });
  }
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  const code = Object.keys(DB_ERRORS).find((k) => msg.includes(k));
  if (code) {
    const [status, message] = DB_ERRORS[code]!;
    return NextResponse.json({ ok: false, error: code === "permission denied" ? "forbidden" : code, message }, { status });
  }
  console.error(e);
  return NextResponse.json({ ok: false, error: "server_error", message: "처리 중 오류가 발생했습니다." }, { status: 500 });
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  return schema.parse(await req.json());
}

/** Supabase returns { data, error }; turn error into a throw so fail() maps it. */
export function unwrap<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
