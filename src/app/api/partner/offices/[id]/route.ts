import { z } from "zod";
import { supabaseForRequest } from "@/lib/supabase/server";
import { body, fail, ok, unwrap } from "@/server/http";

const Schema = z.object({
  address: z.string().trim().max(200).nullable(),
  phone: z.string().trim().max(30).nullable(),
  serviceSigungu: z.array(z.string().trim().min(1).max(30)).max(50),
  intro: z.string().trim().max(1000).nullable(),
});

/** 사무소 정보 수정 (소속 건축사 누구나: 연락처·주소·수임 지역·소개만. 이름·번호는 관리자) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const i = await body(req, Schema);
    const rows = unwrap(await (await supabaseForRequest()).from("offices")
      .update({ address: i.address || null, phone: i.phone || null, service_sigungu: i.serviceSigungu, intro: i.intro || null })
      .eq("id", (await params).id).select("id"));
    if (!rows?.length) throw new Error("forbidden");
    return ok(null);
  } catch (e) { return fail(e); }
}
