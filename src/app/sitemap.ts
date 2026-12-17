import type { MetadataRoute } from "next";
import { abs } from "@/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const page = (path: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly" = "weekly") =>
    ({ url: abs(path), lastModified: now, changeFrequency, priority });
  return [
    page("/", 1, "daily"),
    page("/check", 0.9),
    page("/diagnosis", 0.8),
    page("/calc", 0.7),
    page("/offices", 0.5),
    page("/partner", 0.4, "monthly"),
    page("/partner/terms", 0.2, "monthly"),
    page("/privacy", 0.2, "monthly"),
    page("/terms", 0.2, "monthly"),
  ];
}
