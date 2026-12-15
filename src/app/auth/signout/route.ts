import { NextResponse } from "next/server";
import { supabaseForRequest } from "@/lib/supabase/server";

export async function POST(req: Request) {
  await (await supabaseForRequest()).auth.signOut();
  return NextResponse.redirect(new URL("/", req.url), { status: 303 });
}
