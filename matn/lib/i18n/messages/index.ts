import { common } from "./common";
import { lab } from "./lab";
import { today } from "./today";
import { shell } from "./shell";
import { library } from "./library";
import { bodyScreen } from "./body-screen";
import { settings } from "./settings";
import { workout } from "./workout";
import { program } from "./program";
import { history } from "./history";
import { progress } from "./progress";
import { onboarding } from "./onboarding";
import { body } from "./body";
import { coach } from "./coach";
import { nutrition } from "./nutrition";
import { calendar } from "./calendar";
import { modes } from "./modes";
import { auth } from "./auth";
import { account } from "./account";
import { admin } from "./admin";
import { privacy } from "./privacy";

/**
 * القاموس الكامل. كل ميزة تضيف ملفها هنا؛ تكرار مفتاح بين ملفين خطأ يكشفه الاختبار.
 */
export const messages = { ...common, ...today, ...lab, ...shell, ...library, ...bodyScreen, ...settings, ...workout, ...program, ...history, ...progress, ...onboarding, ...body, ...coach, ...nutrition, ...calendar, ...modes, ...auth, ...account, ...admin, ...privacy } as const;
export const messageModules = { common, today, lab, shell, library, bodyScreen, settings, workout, program, history, progress, onboarding, body, coach, nutrition, calendar, modes, auth, account, admin, privacy } as const;

export type MessageKey = keyof typeof messages;
