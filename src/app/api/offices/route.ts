import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({
  name: z.string().trim().min(2).max(100),
  representativeName: z.string().trim().min(1).max(50),
  architectLicenseNo: z.string().trim().min(3).max(30),
  officeRegNo: z.string().trim().min(3).max(50),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  serviceSigungu: z.array(z.string().max(30)).max(50).default([]),
});

/** 건축사사무소 등록 신청 → 설정에 따라 자동 승인 또는 관리자 승인 대기 */
export async function POST(req: Request) {
  try {
    const i = await body(req, Schema);
    const sb = await supabaseForRequest();
    const id = unwrap(await sb.rpc("register_office", {
      p_name: i.name, p_rep: i.representativeName, p_license: i.architectLicenseNo, p_reg_no: i.officeRegNo,
      p_address: i.address ?? null, p_phone: i.phone ?? null, p_sigungu: i.serviceSigungu,
    }));
    const office = unwrap(await sb.from("offices").select("status, dispatch_enabled").eq("id", id).maybeSingle()) as
      { status: string; dispatch_enabled: boolean } | null;
    return ok({ id, status: office?.status ?? "pending", dispatchEnabled: office?.dispatch_enabled ?? false }, 201);
  } catch (e) { return fail(e); }
}
