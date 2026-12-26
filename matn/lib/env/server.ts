import "server-only";
import { assertEnv, parseServerEnv, type ServerEnv } from "./schema";

/** متغيرات السيرفر السرية. هذا الملف لا يدخل أي حزمة متصفح (`server-only` يكسر البناء لو حصل). */
let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

export const isProduction = process.env.NODE_ENV === "production";

/** يُستدعى عند إقلاع السيرفر (instrumentation.ts) ومن كل مسار حسابات. */
export function assertServerEnv(): void {
  assertEnv(process.env, isProduction);
}
