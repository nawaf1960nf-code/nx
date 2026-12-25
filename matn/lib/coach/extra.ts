import { getRepo } from "@/lib/db";

/** يحفظ قيمة تحت مفتاح واحد في settings.extra دون لمس مفاتيح المزايا الأخرى. */
export async function saveExtra(userId: string, key: string, value: unknown): Promise<void> {
  const repo = getRepo();
  const current = await repo.getSettings(userId);
  await repo.saveSettings(userId, { extra: { ...(current.extra ?? {}), [key]: value } });
}
