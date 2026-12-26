/** معرّف UUID v4 يتولد على الجهاز. يعمل حتى لو randomUUID غير موجودة (سفاري قديم أو صفحة غير آمنة). */
export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
  return `${h.slice(0, 4).join("")}-${h.slice(4, 6).join("")}-${h.slice(6, 8).join("")}-${h.slice(8, 10).join("")}-${h.slice(10).join("")}`;
}

export function outboxKey(table: string, id: string): string {
  return `${table}:${id}`;
}

/** حقول المزامنة التي لا تدخل في مقارنة «هل المحتوى نفسه؟». */
export const META_FIELDS = ["rev", "deviceId", "updatedAt", "baseServerRev", "sync"] as const;

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined && v !== null) out[key] = stable(v);
    }
    return out;
  }
  return value;
}

/** نسخة قابلة للمقارنة من السجل بدون حقول المزامنة (ترتيب المفاتيح ثابت؛ null وundefined والحقل الغائب سواء، لأن السيرفر يرجّع الحقول الاختيارية null). */
export function contentOf(record: object): string {
  const copy: Record<string, unknown> = { ...(record as Record<string, unknown>) };
  for (const f of META_FIELDS) delete copy[f];
  // «محذوف» على الجهازين = نفس المحتوى حتى لو اختلفت لحظة الحذف (لا نعرض تعارضًا بين حذف وحذف).
  if (copy.deletedAt !== null && copy.deletedAt !== undefined) copy.deletedAt = true;
  return JSON.stringify(stable(copy));
}

export function sameContent(a: object, b: object): boolean {
  return contentOf(a) === contentOf(b);
}
