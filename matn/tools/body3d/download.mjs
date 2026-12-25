// ينزّل أجزاء BodyParts3D (STL) من مرآة جيت هاب إلى raw/ (خارج جيت). الموقع الرسمي غير متاح من بيئة البناء.
// النسخة مثبتة على commit محدد حتى يكون البناء قابلًا للإعادة.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = "https://github.com/Kevin-Mattheus-Moerman/BodyParts3D";
const COMMIT = "2c83c698788cff57f6317bddcf712e7acfbea7d8"; // وسم v1.0.0
// BODY3D_RAW: مجلد بديل (للتجربة فقط)
const dir = process.env.BODY3D_RAW ?? path.join(here, "raw/src");
const stl = path.join(dir, "assets/BodyParts3D_data/stl");
const git = (args, cwd) => execFileSync("git", args, { cwd, stdio: "inherit" });

if (existsSync(stl) && readdirSync(stl).length >= 934) {
  console.log("الأجزاء موجودة:", stl);
} else {
  mkdirSync(path.dirname(dir), { recursive: true });
  if (!existsSync(path.join(dir, ".git"))) git(["clone", "--filter=blob:none", "--no-checkout", REPO, dir]);
  git(["sparse-checkout", "init", "--no-cone"], dir);
  // فقط مجلد STL (حوالي 1.3 جيجا) + جداول الأسماء والترخيص
  git(["sparse-checkout", "set", "/assets/BodyParts3D_data/stl/", "/assets/BodyParts3D_data/*.txt", "/assets/BodyParts3D_data/LICENSE_content", "/assets/BodyParts3D_data/README_e.html"], dir);
  git(["checkout", COMMIT], dir);
  console.log("تم التنزيل:", readdirSync(stl).length, "ملف");
}
