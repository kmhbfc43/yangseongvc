import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Supabase client bound to the signed-in user's session (cookies).
 * Uses the public anon key — every query runs under the user's own permissions (RLS),
 * so a bug in a route handler cannot expose another user's data.
 * The service-role key is intentionally not used anywhere in request handling.
 */
export async function supabaseForRequest() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a Server Component — middleware refreshes the session instead */
        }
      },
    },
  });
}

export type Supabase = Awaited<ReturnType<typeof supabaseForRequest>>;
