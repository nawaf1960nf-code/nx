"use client";

import { createContext, useContext } from "react";
import { GUEST_USER_ID } from "@/lib/db/schema";

/**
 * هوية المستخدم الحالي. الآن الكل ضيف؛ مرحلة الحسابات تمرّر المعرّف الحقيقي عبر
 * `UserIdContext.Provider` في جذر التطبيق، ولا يتغير أي مكوّن يستخدم `useUserId()`.
 */
export const UserIdContext = createContext<string>(GUEST_USER_ID);

export function useUserId(): string {
  return useContext(UserIdContext);
}

export function isGuest(userId: string): boolean {
  return userId === GUEST_USER_ID;
}
