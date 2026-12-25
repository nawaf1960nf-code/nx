import { buildManifest } from "@/lib/site/manifest";

/** ملف التعريف بالإنجليزية لمن اختار الواجهة الإنجليزية. ثابت: لا يقرأ الطلب. */
export function GET(): Response {
  return new Response(JSON.stringify(buildManifest("en")), {
    headers: { "content-type": "application/manifest+json; charset=utf-8" },
  });
}
