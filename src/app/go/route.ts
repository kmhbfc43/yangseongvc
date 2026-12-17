import { NextResponse } from "next/server";
import { supabaseForRequest } from "@/lib/supabase/server";
import { getMe } from "@/server/me";

export const dynamic = "force-dynamic";

/** 로그인 직후 역할에 맞는 화면으로: 관리자 → 관리, 사무소 소속 → 건축사, 그 밖 → 내 접수 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  try {
    const me = await getMe(await supabaseForRequest());
    const to = !me.user ? "/login" : me.role === "admin" ? "/admin" : me.offices.length ? "/partner" : "/my";
    return NextResponse.redirect(new URL(to, origin));
  } catch { return NextResponse.redirect(new URL("/", origin)); }
}
