/** @type {import('next').NextConfig} */
const nextConfig = {
  // 메타데이터(title, canonical, 네이버·구글 소유확인 태그)를 모든 방문자에게 <head> 안에 바로 넣음.
  // Next 15 기본값은 일부 봇에게만 <head>에 넣고 나머지는 본문 뒤쪽으로 늦게 보내서, 네이버 소유확인이 태그를 못 찾음.
  htmlLimitedBots: /.*/,
  async redirects() {
    // 2026-12-16: 건축사 화면 주소 /office → /partner
    return [
      { source: "/office", destination: "/partner", permanent: true },
      { source: "/office/:path*", destination: "/partner/:path*", permanent: true },
    ];
  },
  async rewrites() {
    // 실무 플랫폼 프로토타입 (정적 HTML, public/platform/index.html)
    return [
      { source: "/platform", destination: "/platform/index.html" },
      { source: "/platform/", destination: "/platform/index.html" },
    ];
  },
};

export default nextConfig;
