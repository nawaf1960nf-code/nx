import type { MetadataRoute } from "next";
import { buildManifest } from "@/lib/site/manifest";

/** النسخة العربية (الافتراضية). الإنجليزية في app/manifest-en.webmanifest ويبدّل الرابط components/pwa/manifest-link.tsx. */
export default function manifest(): MetadataRoute.Manifest {
  return buildManifest("ar-m");
}
