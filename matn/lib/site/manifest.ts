import type { MetadataRoute } from "next";
import { getTranslator, type Voice } from "@/lib/i18n";

/** ملف تعريف التطبيق (PWA) بلغة محددة. النصوص من lib/i18n. */
export function buildManifest(voice: Voice): MetadataRoute.Manifest {
  const { t, locale, dir } = getTranslator(voice);
  return {
    name: t("manifest.name"),
    short_name: t("app.name"),
    description: t("manifest.description"),
    lang: locale,
    dir,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0c1719",
    theme_color: "#0c1719",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** مسار النسخة الإنجليزية من ملف التعريف (app/manifest-en.webmanifest). */
export const MANIFEST_EN_HREF = "/manifest-en.webmanifest";
