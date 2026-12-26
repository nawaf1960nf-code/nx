"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, type ApiFail } from "@/lib/auth/client";

export interface Remote<T> {
  data: T | null;
  error: ApiFail | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** قراءة من /api مع إعادة تحميل يدوية بعد كل فعل. لا تخزين مؤقت: البيانات مشتركة بين طرفين وتتغير من الطرف الآخر. */
export function useRemote<T>(path: string | null): Remote<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiFail | null; loading: boolean }>({ data: null, error: null, loading: path !== null });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (path === null) return;
    const mine = ++seq.current;
    const res = await api<T>(path);
    if (mine !== seq.current) return;
    setState((prev) => (res.ok ? { data: res.data, error: null, loading: false } : { data: prev.data, error: res, loading: false }));
  }, [path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { ...state, reload };
}

const subscribeNever = () => () => {};

/** قيمة تُقرأ من المتصفح فقط (أصل الصفحة، دعم ميزة): `server` أثناء التجهيز المسبق ثم القيمة الحقيقية بعد الترطيب. */
export function useClientValue<T extends string | number | boolean | null>(read: () => T, server: T): T {
  return useSyncExternalStore(subscribeNever, read, () => server);
}
