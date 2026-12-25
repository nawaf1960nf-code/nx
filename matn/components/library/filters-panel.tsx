"use client";

import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { Chip } from "@/components/ui";
import { MUSCLES, type EquipmentId, type Level, type MuscleId, type Place } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { FILTER_EQUIPMENT, LEVELS, PLACES, equipmentKey, levelKey, placeKey, type LibraryFilters } from "./taxonomy";

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-bold text-muted">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

export interface FiltersPanelProps {
  value: LibraryFilters;
  onChange: (next: LibraryFilters) => void;
  /** أقسام تُخفى (شاشة الجسم تختار العضلات من المجسم). */
  hide?: readonly ("muscles" | "place")[];
  equipment?: readonly EquipmentId[];
}

/** فلاتر المكتبة: العضلة، المعدات، المستوى، المكان. تُستخدم داخل ورقة على الجوال وكعمود جانبي على الكمبيوتر. */
export function FiltersPanel({ value, onChange, hide = [], equipment = FILTER_EQUIPMENT }: FiltersPanelProps) {
  const { t, locale } = useT();
  return (
    <div className="flex flex-col gap-5" data-testid="filters-panel">
      {!hide.includes("muscles") && (
        <Group title={t("library.filters.muscle")}>
          {MUSCLES.map((id: MuscleId) => (
            <Chip key={id} data-filter={`muscle:${id}`} selected={value.muscles.includes(id)} onClick={() => onChange({ ...value, muscles: toggle(value.muscles, id) })}>
              {MUSCLE_NAMES[id][locale]}
            </Chip>
          ))}
        </Group>
      )}
      <Group title={t("library.filters.equipment")}>
        {equipment.map((id) => (
          <Chip key={id} data-filter={`equipment:${id}`} selected={value.equipment.includes(id)} onClick={() => onChange({ ...value, equipment: toggle(value.equipment, id) })}>
            {t(equipmentKey(id))}
          </Chip>
        ))}
      </Group>
      <Group title={t("library.filters.level")}>
        {LEVELS.map((id: Level) => (
          <Chip key={id} data-filter={`level:${id}`} selected={value.level === id} onClick={() => onChange({ ...value, level: value.level === id ? null : id })}>
            {t(levelKey(id))}
          </Chip>
        ))}
      </Group>
      {!hide.includes("place") && (
        <Group title={t("library.filters.place")}>
          {PLACES.map((id: Place) => (
            <Chip key={id} data-filter={`place:${id}`} selected={value.place === id} onClick={() => onChange({ ...value, place: value.place === id ? null : id })}>
              {t(placeKey(id))}
            </Chip>
          ))}
        </Group>
      )}
    </div>
  );
}
