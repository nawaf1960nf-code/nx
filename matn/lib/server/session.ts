import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env/server";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * هوية الطلب على السيرفر. القاعدة: لا نثق بأي شيء يقوله المتصفح عن نفسه.
 * - `getUser()` يسأل خادم سوبابيس عن صاحب الرمز (لا يكتفي بقراءة الكوكي).
 * - المالك = صف profiles دوره owner (تحدده القاعدة من private.owner_emails بعد تأكيد الإيميل)
 *   **و** إيميله في OWNER_EMAILS على السيرفر. مفتاحان: اختراق أحدهما لا يكفي.
 */

export interface ProfileRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  birth_date: string | null;
  sex: "male" | "female" | null;
  locale: string;
  role: "user" | "coach" | "owner";
  disabled_at: string | null;
  created_at: string;
}

export interface SessionContext {
  supabase: SupabaseClient;
  user: User;
  profile: ProfileRow | null;
  isOwner: boolean;
}

export const PROFILE_COLUMNS = "id, full_name, phone, birth_date, sex, locale, role, disabled_at, created_at";

export function isOwnerIdentity(user: Pick<User, "email" | "email_confirmed_at">, profile: Pick<ProfileRow, "role" | "disabled_at"> | null, ownerEmails: readonly string[]): boolean {
  if (!profile || profile.role !== "owner" || profile.disabled_at !== null) return false;
  if (!user.email || !user.email_confirmed_at) return false;
  return ownerEmails.includes(user.email.toLowerCase());
}

/** الجلسة الحالية أو null. الحساب المعطَّل يُعامل كغير مسجَّل. */
export async function getSessionContext(): Promise<SessionContext | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", data.user.id).maybeSingle<ProfileRow>();
  if (profile?.disabled_at) return null;
  return { supabase, user: data.user, profile: profile ?? null, isOwner: isOwnerIdentity(data.user, profile ?? null, serverEnv().ownerEmails) };
}
