import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "@/seo";

/** 예전 주소. 이 주소로 들어오면 대표 주소(NEXT_PUBLIC_SITE_URL)로 영구 이동합니다. */
const OLD_HOSTS = ["yangseongvc.vercel.app"];

// Keeps the Supabase auth session fresh on every request.
// Skipped when Supabase isn't configured yet, so a first deploy (address search only) still works.
export async function middleware(request: NextRequest) {
  // 대표 주소는 NEXT_PUBLIC_SITE_URL 하나로 정합니다 (canonical·sitemap·robots·공유 미리보기·이 이동 모두 같은 값).
  // 값이 vercel.app 그대로면 이동하지 않습니다.
  const host = request.headers.get("host");
  if (host && host !== SITE_URL.host && OLD_HOSTS.includes(host)) {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, SITE_URL.origin);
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
