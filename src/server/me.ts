import type { Supabase } from "@/lib/supabase/server";

export interface MyOffice { id: string; name: string; status: "pending" | "approved" | "suspended"; dispatchEnabled: boolean; isOperator: boolean; memberRole: string }
export interface Me {
  user: { id: string; email: string | null; name: string } | null;
  role: "citizen" | "architect" | "admin" | null;
  offices: MyOffice[];
}

/** Who is signed in, their role and their 건축사사무소 memberships. Never throws for a signed-out visitor. */
export async function getMe(sb: Supabase): Promise<Me> {
  const user = (await sb.auth.getUser()).data.user;
  if (!user) return { user: null, role: null, offices: [] };
  const [profile, members] = await Promise.all([
    sb.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle(),
    sb.from("office_members").select("member_role, offices(id, name, status, dispatch_enabled, is_operator)").eq("user_id", user.id),
  ]);
  type Row = { member_role: string; offices: { id: string; name: string; status: MyOffice["status"]; dispatch_enabled: boolean; is_operator: boolean } | null };
  const offices = ((members.data ?? []) as unknown as Row[])
    .filter((m) => m.offices)
    .map((m) => ({ id: m.offices!.id, name: m.offices!.name, status: m.offices!.status, dispatchEnabled: m.offices!.dispatch_enabled, isOperator: !!m.offices!.is_operator, memberRole: m.member_role }));
  return {
    user: { id: user.id, email: user.email ?? null, name: (profile.data?.full_name as string | undefined) ?? "" },
    role: (profile.data?.role as Me["role"]) ?? "citizen",
    offices,
  };
}
