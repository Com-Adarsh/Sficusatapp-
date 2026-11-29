import type { MetadataRoute } from "next";

const SITE_URL = "https://sficusatapp.vercel.app";

const publicRoutes = [
  // Public pages that read live, published data or are static guidance.
  "/",
  "/resources",
  "/resources/browse",
  "/opportunities",
  "/opportunities/browse",
  "/scholarships",
  "/updates",
  "/support",
  "/support/issues",
  "/support/interventions",
  "/support/helpdesk",
  "/aashraya",
  "/aashraya/camps",
  "/sahayi",
  "/samskara",
  "/samskara/events",
  "/samskara/competitions",
  "/samskara/magazine",
  "/samskara/gallery",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const staticUrls = publicRoutes.map((path) => ({
    url: new URL(path, SITE_URL).toString(),
  }));

  // Add generated public URLs here later, for example verified certificates
  // or other published content with stable canonical URLs.
  const dynamicUrls: MetadataRoute.Sitemap = [];

  return [...staticUrls, ...dynamicUrls];
}
