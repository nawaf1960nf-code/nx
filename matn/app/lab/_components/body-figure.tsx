import type { MuscleId } from "@/lib/domain/types";
import { cn } from "@/components/ui/cn";

/**
 * رسم ثنائي الأبعاد مبسّط للجسم (بديل مؤقت للمجسم ثلاثي الأبعاد في المرحلة 3).
 * كل قطعة مربوطة بمعرّفات العضلات نفسها المستخدمة في المكتبة والبرامج.
 */

interface Region {
  d: string;
  muscles: MuscleId[];
  /** قطعة في المنتصف لا تُكرَّر بالمرآة. */
  center?: boolean;
}

const HEAD = "M100 10c11 0 19 10 19 23s-8 24-19 24-19-11-19-24 8-23 19-23Z";
const HAND = "M33 216c5 0 8 5 8 11s-3 12-8 12-8-6-8-12 3-11 8-11Z";
const KNEE = "M81 303c6 0 11 3 11 8s-5 8-11 8-11-3-11-8 5-8 11-8Z";
const FOOT = "M73 404h16l3 13c-8 5-20 5-27 0Z";

const ARM_UPPER = "M41 111c-7 14-9 30-7 45 4 6 14 5 18-2 4-14 4-29 2-42-4 3-9 3-13-1Z";
const ARM_LOWER = "M33 161c-5 16-7 34-5 51l12 2c6-14 10-33 11-52-5 4-13 4-18-1Z";
const DELT = "M61 75c-14 0-23 12-22 29 1 6 7 8 13 4 6-8 10-18 11-31Z";
const SHIN = "M70 322c-4 25-2 53 4 78h14c4-25 6-53 4-78-6 4-16 4-22 0Z";

const FRONT: Region[] = [
  { d: "M89 55h22l3 15H86Z", muscles: ["neck"], center: true },
  { d: "M85 62 63 74h22Z", muscles: ["traps"] },
  { d: DELT, muscles: ["front_delts", "side_delts"] },
  { d: "M66 77h32v35c-10 8-26 6-34-4-2-10-1-22 2-31Z", muscles: ["chest"] },
  { d: ARM_UPPER, muscles: ["biceps"] },
  { d: ARM_LOWER, muscles: ["forearms"] },
  { d: "M83 120h34l-2 64c-6 6-24 6-30 0Z", muscles: ["abs"], center: true },
  { d: "M64 115c2 26 4 50 8 71l8-2-2-64c-6 0-10-2-14-5Z", muscles: ["obliques"] },
  { d: "M72 190l26 4v20c-10-2-20-10-28-18Z", muscles: ["hip_flexors", "adductors"] },
  { d: "M68 201c-6 30-6 68 2 98h22c6-30 7-58 6-81-12-2-22-8-30-17Z", muscles: ["quads"] },
  { d: SHIN, muscles: ["calves"] },
];

const BACK: Region[] = [
  { d: "M89 55h22l3 13H86Z", muscles: ["neck"], center: true },
  { d: "M100 70l25 5-12 34-13 12-13-12-12-34Z", muscles: ["traps"], center: true },
  { d: DELT, muscles: ["rear_delts", "side_delts"] },
  { d: "M64 79l10-2 12 34-3 12-19-11Z", muscles: ["upper_back"] },
  { d: "M64 115l19 11 15-2v36l-20 12c-8-18-12-38-14-57Z", muscles: ["lats"] },
  { d: "M80 174l18-12h4l18 12-4 18H84Z", muscles: ["lower_back"], center: true },
  { d: ARM_UPPER, muscles: ["triceps"] },
  { d: ARM_LOWER, muscles: ["forearms"] },
  { d: "M70 196h28v36c-10 6-24 4-32-6 0-12 2-22 4-30Z", muscles: ["glutes"] },
  { d: "M66 233c8 8 22 10 32 4 0 24-2 44-6 62H70c-6-20-6-44-4-66Z", muscles: ["hamstrings"] },
  { d: SHIN, muscles: ["calves"] },
];

const NEUTRAL = [HAND, KNEE, FOOT];

export interface BodyFigureProps {
  view: "front" | "back";
  primary: ReadonlyArray<MuscleId>;
  secondary?: ReadonlyArray<MuscleId>;
  /** وصف لقارئ الشاشة. بدونه يُعامل الرسم كزخرفة. */
  label?: string;
  className?: string;
}

export function BodyFigure({ view, primary, secondary = [], label, className }: BodyFigureProps) {
  const regions = view === "front" ? FRONT : BACK;
  const tone = (muscles: MuscleId[]) => {
    if (muscles.some((m) => primary.includes(m))) return "fill-accent stroke-accent-graphic";
    if (muscles.some((m) => secondary.includes(m))) return "fill-body-secondary stroke-body-secondary";
    return "fill-body-idle stroke-body-idle";
  };
  const half = (mirrored: boolean) => (
    <g transform={mirrored ? "translate(200 0) scale(-1 1)" : undefined}>
      {NEUTRAL.map((d) => (
        <path key={d} d={d} className="fill-body-idle stroke-body-idle" />
      ))}
      {regions
        .filter((region) => !region.center)
        .map((region) => (
          <path key={region.d} d={region.d} className={tone(region.muscles)} />
        ))}
    </g>
  );

  return (
    <svg
      viewBox="20 4 160 420"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      strokeWidth="1.5"
      strokeLinejoin="round"
      className={cn("h-full w-auto", className)}
    >
      <path d={HEAD} className="fill-body-idle stroke-body-idle" />
      {half(false)}
      {half(true)}
      {regions
        .filter((region) => region.center)
        .map((region) => (
          <path key={region.d} d={region.d} className={tone(region.muscles)} />
        ))}
    </svg>
  );
}
