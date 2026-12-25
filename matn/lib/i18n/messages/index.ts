import { common } from "./common";
import { lab } from "./lab";
import { today } from "./today";

/**
 * القاموس الكامل. كل ميزة تضيف ملفها هنا؛ تكرار مفتاح بين ملفين خطأ يكشفه الاختبار.
 */
export const messages = { ...common, ...today, ...lab } as const;
export const messageModules = { common, today, lab } as const;

export type MessageKey = keyof typeof messages;
