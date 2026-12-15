import type { MetadataRoute } from "next";
import { abs } from "@/seo";

/** 검색·AI 검색 크롤러 허용, 개인 화면·관리 화면·API 제외 */
export default function robots(): MetadataRoute.Robots {
  const disallow = ["/my", "/admin", "/login", "/auth/", "/api/", "/partner/cases/"];
  return {
    rules: [
      { userAgent: ["Yeti", "Googlebot", "OAI-SearchBot", "PerplexityBot", "ChatGPT-User", "Daum"], allow: "/", disallow },
      { userAgent: "*", allow: "/", disallow },
    ],
    sitemap: abs("/sitemap.xml"),
  };
}
