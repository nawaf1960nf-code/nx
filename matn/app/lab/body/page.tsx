import type { Metadata } from "next";
import { translate, DEFAULT_VOICE } from "@/lib/i18n/core";
import { BodyLab } from "./body-lab";
import { bodyLabMessages } from "./messages";

export const metadata: Metadata = { title: translate(bodyLabMessages, DEFAULT_VOICE, "title"), robots: { index: false } };

export default function Page() {
  return <BodyLab />;
}
