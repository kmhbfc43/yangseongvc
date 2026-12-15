"use client";
import { createBrowserClient } from "@supabase/ssr";

/** Browser client — used only to start sign-in (magic link / Kakao). Data goes through /api routes. */
export function supabaseBrowser() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
