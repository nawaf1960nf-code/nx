/** تنزيل نص كملف عبر Blob ورابط مؤقت (بلا أي طلب شبكة). */
export function downloadText(fileName: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** يقرأ ملفًا كنص UTF-8 بعد فحص الحجم (لا يحمّل ملفًا ضخمًا في الذاكرة). */
export async function readFileText(file: File, maxBytes: number): Promise<string | null> {
  if (file.size > maxBytes) return null;
  return file.text();
}
