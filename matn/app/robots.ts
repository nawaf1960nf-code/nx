import type { MetadataRoute } from "next";
import { isIndexingAllowed } from "@/lib/site/indexing";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const indexing = await isIndexingAllowed();
  return {
    rules: indexing ? { userAgent: "*", allow: "/", disallow: ["/lab/", "/api/", "/auth/", "/admin", "/account", "/login", "/signup", "/reset", "/confirm"] } : { userAgent: "*", disallow: "/" },
  };
}
