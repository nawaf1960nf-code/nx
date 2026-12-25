// يولّد أيقونات التطبيق من public/icons/logo-mark.svg.
// التشغيل: node docs/design/make-icons.mjs
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const icons = path.join(root, "public/icons");
const ACCENT = "#f0a92b";

const source = await readFile(path.join(icons, "logo-mark.svg"), "utf8");
// الرمز وحده (بدون البلاطة) للأيقونات التي يملأ لونها المربع كاملًا.
const glyph = source.replace(/<rect[^>]*\/>/, "");

const render = (svg, size) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png();

/** أيقونة بخلفية ممتدة للحواف والرمز داخل المنطقة الآمنة (scale من عرض المربع). */
async function fullBleed(size, scale) {
  const inner = Math.round(size * scale);
  const mark = await render(glyph, inner).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: ACCENT } })
    .composite([{ input: mark, gravity: "center" }])
    .png({ compressionLevel: 9 });
}

await render(source, 192).toFile(path.join(icons, "icon-192.png"));
await render(source, 512).toFile(path.join(icons, "icon-512.png"));
// maskable: المنطقة الآمنة دائرة قطرها 80%؛ الرمز يأخذ 72% من العرض.
await (await fullBleed(512, 0.72)).toFile(path.join(icons, "icon-maskable-512.png"));
await (await fullBleed(192, 0.72)).toFile(path.join(icons, "icon-maskable-192.png"));
// آيفون يقص الزوايا بنفسه ولا يدعم الشفافية: مربع كامل.
await (await fullBleed(180, 0.86)).flatten({ background: ACCENT }).toFile(path.join(icons, "apple-touch-icon.png"));

// favicon.ico: حاوية ICO فيها PNG واحد 32×32 (مدعومة في كل المتصفحات الحالية).
const png32 = await render(source, 32).toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png32.length, 14);
header.writeUInt32LE(22, 18);
await writeFile(path.join(root, "app/favicon.ico"), Buffer.concat([header, png32]));

console.log("icons written to public/icons and app/favicon.ico");
