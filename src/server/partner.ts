import type { Supabase } from "@/lib/supabase/server";
import { unwrap } from "./http";
import { getMe } from "./me";

export interface PartnerOffice {
  id: string; name: string; representative_name: string; architect_license_no: string; office_reg_no: string;
  address: string | null; phone: string | null; service_sigungu: string[]; intro: string | null;
  status: "pending" | "approved" | "suspended"; dispatch_enabled: boolean; is_operator: boolean;
  partner_terms_version: string | null; partner_terms_accepted_at: string | null;
  office_members: { user_id: string; profiles: { full_name: string } | null }[];
}
export interface OpenCall {
  case_id: string; case_no: string; address_public: string; sido: string | null; sigungu: string | null;
  building_type: string | null; violation_summary: string | null; est_violation_area: number | null;
  completed_by_cutoff: string | null; created_at: string; self_check_total: number | null; self_check_verdict: string | null;
  my_application_id: string | null; my_application_status: string | null;
}
export interface Offer {
  id: string; case_id: string; office_id: string; case_no: string; address_public: string; note: string | null;
  expires_at: string; status: "pending" | "accepted" | "declined" | "expired" | "cancelled"; created_at: string; decided_at: string | null;
  decline_reason: string | null;
}
export interface Application {
  id: string; case_id: string; office_id: string; case_no: string; address_public: string; note: string | null;
  est_fee_krw: number | null; earliest_visit: string | null; status: "pending" | "accepted" | "declined" | "withdrawn";
  created_at: string; decided_at: string | null;
}

/** 파트너 화면 한 번에 불러오기. 모든 조회는 로그인한 사람 권한(RLS)으로. */
export async function partnerOverview(sb: Supabase) {
  const me = await getMe(sb);
  if (!me.user) return { me, settings: null, offices: [], calls: [], applications: [], offers: [], cases: [] };
  const ids = me.offices.map((o) => o.id);
  const settings = unwrap(await sb.rpc("public_settings")) as { case_auto_assign: boolean; partner_terms_version: string; office_auto_approve: boolean };
  if (!ids.length) return { me, settings, offices: [], calls: [], applications: [], offers: [], cases: [] };

  const canWork = me.offices.some((o) => o.status === "approved");
  const canApply = me.offices.some((o) => o.status === "approved" && o.dispatchEnabled);
  const [offices, calls, applications, cases, offers] = await Promise.all([
    sb.from("offices")
      .select("id, name, representative_name, architect_license_no, office_reg_no, address, phone, service_sigungu, intro, status, dispatch_enabled, is_operator, partner_terms_version, partner_terms_accepted_at, office_members(user_id, profiles(full_name))")
      .in("id", ids),
    canApply ? sb.rpc("list_open_calls") : Promise.resolve({ data: [], error: null }),
    sb.from("case_applications")
      .select("id, case_id, office_id, case_no, address_public, note, est_fee_krw, earliest_visit, status, created_at, decided_at")
      .in("office_id", ids).order("created_at", { ascending: false }).limit(200),
    canWork
      ? sb.from("cases").select("id, case_no, stage, address, building_type, est_violation_area, office_id, created_at, updated_at, contracts(citizen_signed_at), fee_change_requests(status)")
          .in("office_id", ids).order("updated_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    sb.from("assignment_offers")
      .select("id, case_id, office_id, case_no, address_public, note, expires_at, status, created_at, decided_at, decline_reason")
      .in("office_id", ids).order("created_at", { ascending: false }).limit(100),
  ]);
  return {
    me, settings,
    offices: unwrap(offices) as unknown as PartnerOffice[],
    calls: unwrap(calls) as OpenCall[],
    applications: unwrap(applications) as Application[],
    offers: unwrap(offers) as Offer[],
    cases: unwrap(cases) as unknown[],
  };
}
