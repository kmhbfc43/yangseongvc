/**
 * 사이트 대표 주소. 이 값 하나가 canonical, sitemap.xml, robots.txt, 공유 미리보기, vercel.app → 대표 주소 이동을 정합니다.
 * Vercel 환경변수 NEXT_PUBLIC_SITE_URL (예: https://xn--yk3bv0txji.kr = 특조법.kr). 바꾼 뒤에는 다시 배포해야 적용됩니다.
 * 나중에 다른 도메인으로 옮기면: 이 값을 새 주소로 바꾸고, Vercel Domains 에서 특조법.kr 을 새 주소로 308 redirect 하세요.
 * 비어 있으면 vercel.app 주소를 씁니다.
 */
export const SITE_URL = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://yangseongvc.vercel.app");
export const abs = (path = "/") => new URL(path, SITE_URL).toString();

export const OG_IMAGES = [{ url: "/og.png", width: 1200, height: 630, alt: "위반건축물 양성화 1분 자가진단" }];

/** 공개 페이지 메타데이터: 대표 주소(canonical) + 공유 미리보기 */
export function pageMeta(path: string, title: string, description: string) {
  return {
    title,
    description,
    alternates: { canonical: path },
    // 페이지별 openGraph 는 사이트 공통 값을 통째로 덮어쓰므로 이미지·사이트명도 다시 넣음
    openGraph: { type: "website", locale: "ko_KR", siteName: "양성화 자가진단", title, description, url: path, images: OG_IMAGES },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}
