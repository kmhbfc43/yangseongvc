/** @type {import('next').NextConfig} */
const nextConfig = {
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
