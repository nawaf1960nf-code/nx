"use client";

import { useState } from "react";
import { Chip, cn } from "@/components/ui";
import type { ISODate } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { weekdayOf } from "@/lib/programs";
import { dateForDisplay, isValidISODate, mostRecentWeekday } from "@/lib/workout/dates";

/** ترتيب عرض أيام الأسبوع: من السبت. */
const WEEKDAYS = [6, 0, 1, 2, 3, 4, 5] as const;

export interface StartDatePickerProps {
  today: ISODate;
  value: ISODate;
  onChange: (date: ISODate) => void;
}

/**
 * اختيار بداية البرنامج: يوم الأسبوع الذي يكون «اليوم 1»، ومنه تاريخ البداية
 * (أقرب مرة مرّ فيها ذلك اليوم)، مع حقل تاريخ لمن بدأ قبل أسابيع.
 */
export function StartDatePicker({ today, value, onChange }: StartDatePickerProps) {
  const { t, date } = useT();
  const [text, setText] = useState<string | null>(null);
  const weekday = weekdayOf(value);
  // يوم مرجعي لكل يوم أسبوع (لاسمه فقط).
  const nameOf = (wd: number) => date(dateForDisplay(mostRecentWeekday(today, wd)), { weekday: "long", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="text-sm font-medium text-muted">{t("firstRun.dayOne")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEEKDAYS.map((wd) => (
            <Chip
              key={wd}
              selected={wd === weekday}
              data-testid={`weekday-${wd}`}
              onClick={() => {
                setText(null);
                onChange(mostRecentWeekday(today, wd));
              }}
            >
              {nameOf(wd)}
            </Chip>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted">{t("firstRun.startDate")}</span>
        <input
          type="date"
          dir="ltr"
          data-testid="start-date"
          value={text ?? value}
          max="2100-12-31"
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            if (isValidISODate(next)) onChange(next);
          }}
          onBlur={() => setText(null)}
          className={cn(
            "min-h-touch-lg w-full rounded-md border border-border-strong bg-surface px-4 text-start font-display text-lg font-bold tabular-nums text-fg",
            "hover:border-fg",
          )}
        />
        <span className="text-sm text-muted">
          {value > today
            ? t("firstRun.startsLater", { date: date(dateForDisplay(value), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) })
            : t("firstRun.startDate.hint")}
        </span>
      </label>
    </div>
  );
}
