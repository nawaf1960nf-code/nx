/**
 * محادثة المدرب: تُحفظ محليًا في جدول meta داخل IndexedDB (مثل لقطة خطة التمرين)، لا تُرفع للسيرفر،
 * وتُمسح بزر واحد. لا يوجد نوع سجل للمحادثة في lib/domain، ولا حاجة لمزامنتها.
 */
import { getDb } from "@/lib/db";
import type { ISODateTime } from "@/lib/domain/types";
import type { Answer } from "./answer";

export interface ChatMessage {
  id: string;
  role: "user" | "coach";
  at: ISODateTime;
  /** نص المستخدم كما كتبه. */
  text?: string;
  /** جواب المدرب كأجزاء (يُعرض بصيغة الخطاب الحالية). */
  answer?: Answer;
}

/** نحتفظ بآخر 60 رسالة فقط. */
export const CHAT_LIMIT = 60;
/** أقصى طول لسؤال واحد. */
export const QUESTION_MAX = 300;

export const chatKey = (userId: string) => `coach:chat:${userId}`;

function isMessage(v: unknown): v is ChatMessage {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Partial<ChatMessage>;
  return typeof m.id === "string" && (m.role === "user" || m.role === "coach") && typeof m.at === "string";
}

export function readMessages(value: unknown): ChatMessage[] {
  return Array.isArray(value) ? value.filter(isMessage) : [];
}

export async function loadChat(userId: string): Promise<ChatMessage[]> {
  const row = await getDb().meta.get(chatKey(userId));
  return readMessages(row?.value);
}

export async function appendChat(userId: string, messages: readonly ChatMessage[]): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.meta, async () => {
    const row = await db.meta.get(chatKey(userId));
    const next = [...readMessages(row?.value), ...messages].slice(-CHAT_LIMIT);
    await db.meta.put({ key: chatKey(userId), value: next });
  });
}

export async function clearChat(userId: string): Promise<void> {
  await getDb().meta.delete(chatKey(userId));
}
