import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseForRequest } from "@/lib/supabase/server";

/** Only same-site paths, so the login link can't be turned into an open redirect. */
function safeNext(v: string | null): string {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/go";
}

/**
 * Landing point for the email login link and for Kakao.
 * Handles both the PKCE `code` flow and the `token_hash` flow.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const sb = await supabaseForRequest();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let error: string | null = url.searchParams.get("error_description");
  if (!error && code) error = (await sb.auth.exchangeCodeForSession(code)).error?.message ?? null;
  else if (!error && tokenHash && type) error = (await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error?.message ?? null;
  else if (!error) error = "missing_code";
  if (error) {
    console.error("auth callback:", error);
    return NextResponse.redirect(new URL(`/login?error=link&next=${encodeURIComponent(next)}`, url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
