import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Keeps the Supabase auth session fresh on every request.
// Skipped when Supabase isn't configured yet, so a first deploy (address search only) still works.
export async function middleware(request: NextRequest) {
  // 도메인 연결 후: 예전 vercel.app 주소로 들어오면 새 도메인으로 영구 이동 (CANONICAL_HOST 예: xn--yk3bv0txji.kr)
  const canonical = process.env.CANONICAL_HOST;
  if (canonical && request.headers.get("host") === "yangseongvc.vercel.app") {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${canonical}`);
    return NextResponse.redirect(to, 308);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

// 지도 타일은 로그인 확인이 필요 없고 수가 많으므로 제외
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/map-tile|og.png).*)"] };
