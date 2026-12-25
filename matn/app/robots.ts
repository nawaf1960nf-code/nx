import type { MetadataRoute } from "next";
import { isIndexingAllowed } from "@/lib/site/indexing";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: isIndexingAllowed() ? { userAgent: "*", allow: "/", disallow: ["/lab/", "/api/", "/auth/"] } : { userAgent: "*", disallow: "/" },
  };
}
