import { supabaseForRequest } from "@/lib/supabase/server";
import { withdrawCase } from "@/server/cases";
import { fail, ok } from "@/server/http";

/** 민원인: 계약 전 철회 (쿠키 토큰 또는 로그인 계정) */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await withdrawCase(await supabaseForRequest(), (await params).id); return ok(null); } catch (e) { return fail(e); }
}
