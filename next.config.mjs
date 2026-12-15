/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    // 실무 플랫폼 프로토타입 (정적 HTML, public/platform/index.html)
    return [
      { source: "/platform", destination: "/platform/index.html" },
      { source: "/platform/", destination: "/platform/index.html" },
    ];
  },
};

export default nextConfig;
