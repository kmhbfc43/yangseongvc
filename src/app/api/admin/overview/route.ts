import { supabaseForRequest } from "@/lib/supabase/server";
import { fail, ok, unwrap } from "@/server/http";
import { getMe } from "@/server/me";

export const dynamic = "force-dynamic";

/** 관리자 화면 데이터: 설정, 사무소 전체, 사건 전체(연락처 포함). RLS가 관리자에게만 전체 행을 보여 줌. */
export async function GET() {
  try {
    const sb = await supabaseForRequest();
    const me = await getMe(sb);
    if (!me.user) throw new Error("auth_required");
    if (me.role !== "admin") throw new Error("admin_only");
    const [settings, offices, cases, applications, offers, feeRequests] = await Promise.all([
      sb.from("app_settings").select("key, value, description, updated_at").order("key"),
      sb.from("offices").select("id, name, representative_name, architect_license_no, office_reg_no, address, phone, service_sigungu, intro, status, dispatch_enabled, is_operator, partner_terms_version, partner_terms_accepted_at, created_at").order("created_at", { ascending: false }),
      sb.from("cases")
        .select("id, case_no, stage, address, sido, sigungu, building_type, violation_summary, est_violation_area, completed_by_cutoff, intake, locked, submitted_anonymously, created_at, updated_at, office_id, offices(name), case_contacts(owner_name, owner_phone), contracts(citizen_signed_at)")
        .order("created_at", { ascending: false })
        .limit(500),
      sb.from("case_applications")
        .select("id, case_id, office_id, note, est_fee_krw, earliest_visit, status, created_at")
        .eq("status", "pending").order("created_at"),
      // 배정 요청: 대기 중 + 최근 30일 결과 (거절 사유 확인용)
      sb.from("assignment_offers")
        .select("id, case_id, office_id, note, expires_at, status, created_at, decided_at, decline_reason")
        .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(500),
      sb.from("fee_change_requests").select("case_id, round, requested_fee_krw, created_at").eq("status", "open"),
    ]);
    return ok({ settings: unwrap(settings), offices: unwrap(offices), cases: unwrap(cases), applications: unwrap(applications), offers: unwrap(offers), feeRequests: unwrap(feeRequests) });
  } catch (e) { return fail(e); }
}
