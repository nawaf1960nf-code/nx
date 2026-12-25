import type { Metadata, Viewport } from "next";
import { Alexandria, IBM_Plex_Sans_Arabic } from "next/font/google";
import { SkipLink } from "@/components/ui/skip-link";
import { RootProviders } from "@/components/shell/root-providers";
import { THEME_COLOR, THEME_INIT_SCRIPT } from "@/components/ui/theme";
import { t } from "@/lib/i18n";
import { isIndexingAllowed } from "@/lib/site/indexing";
import "./globals.css";

/*
 * الخطان يُحمَّلان وقت البناء ويُخدَّمان من نفس الموقع (لا طلبات لقوقل من المتصفح).
 * القراءة: IBM Plex Sans Arabic (فتحات واسعة ونقاط واضحة في المقاسات الصغيرة).
 * العرض والأرقام: Alexandria (كوفي هندسي عريض بوزن ثقيل وأرقام لاتينية واضحة).
 */
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-plex-arabic",
  display: "swap",
});

const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  variable: "--font-alexandria",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: t("app.name"), template: `%s · ${t("app.name")}` },
  description: t("app.description"),
  applicationName: t("app.name"),
  appleWebApp: { capable: true, title: t("app.name"), statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false, email: false, address: false },
  // لا فهرسة حاليًا: المفتاح الوحيد في lib/site/indexing.ts (ومعه app/robots.ts).
  robots: isIndexingAllowed() ? { index: true, follow: true } : { index: false, follow: false, nocache: true },
  icons: {
    icon: [
      { url: "/icons/logo-mark.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // لا نمنع التكبير (إتاحة). cover يمدّ الصفحة تحت النوتش ونعوّض بالحواف الآمنة.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

/*
 * قبل أول رسم: لغة واتجاه الصفحة من صيغة الخطاب المحفوظة (مرآة localStorage لإعدادات القاعدة)،
 * حتى لا تنقلب الصفحة من اليمين لليسار بعد الترطيب عند من اختار الإنجليزية.
 */
const VOICE_INIT_SCRIPT = `try{var v=localStorage.getItem("matn-voice");if(v==="en"){var d=document.documentElement;d.lang="en";d.dir="ltr"}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: سكربت المظهر يضيف data-theme قبل الترطيب عن قصد.
    <html lang="ar" dir="rtl" className={`${plexArabic.variable} ${alexandria.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: VOICE_INIT_SCRIPT }} />
      </head>
      <body>
        <RootProviders>
          <SkipLink />
          {children}
        </RootProviders>
      </body>
    </html>
  );
}
