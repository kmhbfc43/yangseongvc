import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseForRequest } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "invite", "recovery", "email_change"];

/** 같은 사이트 안의 경로만 (열린 리다이렉트 방지). 메일 템플릿에서 전체 주소가 와도 경로만 씀 */
function safeNext(v: string): string {
  try {
    const u = new URL(v, "https://x.invalid");
    const inner = u.searchParams.get("next");
    const path = u.pathname === "/auth/callback" && inner ? inner : u.pathname + u.search;
    return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") && path !== "/auth/confirm" ? path : "/partner";
  } catch { return "/partner"; }
}

/** 로그인 확인 버튼(POST)에서만 일회용 토큰을 씀 */
export async function POST(req: Request) {
  // 다른 사이트에서 보낸 POST는 거절 (남의 계정으로 로그인시키는 공격 방지)
  const from = req.headers.get("origin");
  if (from && new URL(from).host !== new URL(req.url).host) return new NextResponse(null, { status: 403 });
  const form = await req.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "email") as EmailOtpType;
  const rawNext = String(form.get("next") ?? "");
  const next = rawNext ? safeNext(rawNext) : "/partner";
  const origin = new URL(req.url).origin;
  if (!tokenHash || !TYPES.includes(type)) return NextResponse.redirect(new URL("/login?error=link", origin), 303);
  const sb = await supabaseForRequest();
  const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    console.error("auth verify:", error.message);
    return NextResponse.redirect(new URL(`/login?error=link&next=${encodeURIComponent(next)}`, origin), 303);
  }
  return NextResponse.redirect(new URL(next, origin), 303);
}
