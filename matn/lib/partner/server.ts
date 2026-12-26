import "server-only";
import type { NextResponse } from "next/server";
import { fail, ok } from "@/lib/server/api";

/**
 * نتيجة نداء دالة قاعدة من دوال الشريك/المدرب. كلها ترجع JSON فيه status (أو كائن بيانات).
 * خطأ القاعدة لا يُعاد نصه للعميل أبدًا.
 */
export function rpcResponse(result: { data: unknown; error: { code?: string } | null }): NextResponse {
  if (result.error) return result.error.code === "42501" ? fail("forbidden", 403) : fail("server", 502);
  const data = result.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return fail("server", 502);
  const { ok: _ignored, ...rest } = data as Record<string, unknown>;
  void _ignored;
  if (rest.status === "not_found") return fail("not_found", 404);
  return ok(rest);
}
