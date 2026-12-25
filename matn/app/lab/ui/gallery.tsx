"use client";

import {
  ArrowLeftRight,
  Cable,
  CalendarDays,
  ClipboardList,
  Cog,
  Dumbbell,
  Minus,
  Play,
  Plus,
  Trash2,
  Weight,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Logo,
  LogoMark,
  NumberStepper,
  ProgressRing,
  SegmentedControl,
  Sheet,
  Skeleton,
  SkeletonGroup,
  Surface,
  SyncBadge,
  Tabs,
  Tag,
  ThemeToggle,
  Toggle,
  useToast,
} from "@/components/ui";
import { VOICES, type MessageKey, type Voice } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { LabNotice } from "../_components/lab-shell";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-border pt-5">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="mb-4 last:mb-0">
      {label && <p className="mb-2 text-sm text-muted">{label}</p>}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

const SWATCHES: ReadonlyArray<{ name: string; className: string }> = [
  { name: "bg", className: "bg-bg" },
  { name: "surface", className: "bg-surface" },
  { name: "raised", className: "bg-raised" },
  { name: "sunken", className: "bg-sunken" },
  { name: "border", className: "bg-border" },
  { name: "border-strong", className: "bg-border-strong" },
  { name: "fg", className: "bg-fg" },
  { name: "muted", className: "bg-muted" },
  { name: "accent", className: "bg-accent" },
  { name: "accent-soft", className: "bg-accent-soft" },
  { name: "accent-ink", className: "bg-accent-ink" },
  { name: "success", className: "bg-success" },
  { name: "danger", className: "bg-danger" },
  { name: "info", className: "bg-info" },
];

const EQUIPMENT: ReadonlyArray<{ id: string; label: MessageKey; icon: ReactNode }> = [
  { id: "barbell", label: "lab.g.chip.barbell", icon: <Weight /> },
  { id: "dumbbell", label: "lab.g.chip.dumbbell", icon: <Dumbbell /> },
  { id: "cable", label: "lab.g.chip.cable", icon: <Cable /> },
  { id: "machine", label: "lab.g.chip.machine", icon: <Cog /> },
];

export function Gallery() {
  const { t, voice, setVoice } = useT();
  const toast = useToast();
  const [weight, setWeight] = useState(82.5);
  const [reps, setReps] = useState(8);
  const [sleep, setSleep] = useState<1 | 2 | 3 | null>(2);
  const [chips, setChips] = useState<string[]>(["barbell"]);
  const [sound, setSound] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [email, setEmail] = useState("sara.example.com");

  return (
    <>
      <LabNotice />
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pt-5 pb-[calc(var(--safe-bottom)+3rem)] outline-none sm:px-6">
        <header className="flex flex-col gap-4">
          <h1 className="text-3xl font-extrabold">{t("lab.ui")}</h1>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
            <ThemeToggle />
            <SegmentedControl<Voice>
              label={t("voice.label")}
              value={voice}
              onChange={setVoice}
              options={VOICES.map((v) => ({ value: v, label: t(`voice.${v}` as MessageKey) }))}
            />
          </div>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 lg:gap-x-12">
          <Section title={t("lab.g.logo")}>
            <Row>
              <Logo size="lg" />
              <Logo />
              <LogoMark size={4} title={t("app.name")} />
              <LogoMark size={1.5} />
            </Row>
          </Section>

          <Section title={t("lab.g.type")}>
            <p className="font-display text-4xl font-black">{t("lab.g.type.display")}</p>
            <p className="mt-1 font-display text-2xl font-bold">{t("today.start")}</p>
            <p className="mt-2 max-w-prose">{t("lab.g.type.body")}</p>
            <p className="mt-3 font-display text-6xl font-black">
              <Num value={82.5} /> <span className="font-sans text-lg font-medium text-muted">{t("unit.kg")}</span>
            </p>
          </Section>

          <Section title={t("lab.g.colors")}>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-5">
              {SWATCHES.map((swatch) => (
                <li key={swatch.name} className="min-w-0">
                  <span className={`block h-12 rounded-md border border-border ${swatch.className}`} />
                  <bdi dir="ltr" className="block truncate text-xs text-muted">
                    {swatch.name}
                  </bdi>
                </li>
              ))}
            </ul>
          </Section>

          <Section title={t("lab.g.surfaces")}>
            <div className="grid grid-cols-2 gap-3">
              <Surface tone="flat">{t("lab.g.surface.flat")}</Surface>
              <Surface tone="raised">{t("lab.g.surface.raised")}</Surface>
              <Surface tone="sunken">{t("lab.g.surface.sunken")}</Surface>
              <Surface tone="accent">{t("lab.g.surface.accent")}</Surface>
            </div>
          </Section>

          <Section title={t("lab.g.buttons")}>
            <Row>
              <Button>{t("lab.g.primary")}</Button>
              <Button variant="secondary">{t("lab.g.secondary")}</Button>
              <Button variant="ghost">{t("lab.g.ghost")}</Button>
              <Button variant="danger" iconStart={<Trash2 />}>
                {t("action.delete")}
              </Button>
            </Row>
            <Row label={t("lab.g.disabled")}>
              <Button disabled>{t("lab.g.primary")}</Button>
              <Button variant="secondary" disabled>
                {t("lab.g.secondary")}
              </Button>
              <Button variant="danger" disabled>
                {t("action.delete")}
              </Button>
            </Row>
            <Row label={t("lab.g.loading")}>
              <Button loading>{t("action.saving")}</Button>
              <Button variant="secondary" loading>
                {t("action.saving")}
              </Button>
            </Row>
            <Row label={t("lab.g.sizes")}>
              <Button size="md">{t("lab.g.size.md")}</Button>
              <Button size="lg">{t("lab.g.size.lg")}</Button>
              <Button size="xl" iconStart={<Play fill="currentColor" />}>
                {t("lab.g.size.xl")}
              </Button>
            </Row>
          </Section>

          <Section title={t("lab.g.iconButtons")}>
            <Row>
              <IconButton label={t("action.close")} icon={<X />} />
              <IconButton label={t("stepper.increase", { label: t("lab.g.weight") })} icon={<Plus />} variant="secondary" />
              <IconButton label={t("today.start")} icon={<Play fill="currentColor" />} variant="primary" />
              <IconButton label={t("stepper.decrease", { label: t("lab.g.weight") })} icon={<Minus />} variant="secondary" size="lg" />
              <IconButton label={t("lab.g.sheet.title")} icon={<ArrowLeftRight />} variant="secondary" size="xl" />
              <IconButton label={t("action.close")} icon={<X />} variant="secondary" disabled />
            </Row>
          </Section>

          <Section title={t("lab.g.stepper")}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <NumberStepper label={t("lab.g.weight")} value={weight} onChange={setWeight} step={2.5} max={500} unit={t("unit.kg")} size="xl" />
              <NumberStepper label={t("lab.g.reps")} value={reps} onChange={setReps} min={0} max={100} unit={t("lab.g.reps.unit")} size="xl" />
              <NumberStepper label={t("lab.g.weight")} value={weight} onChange={setWeight} step={2.5} max={500} unit={t("unit.kg")} />
              <NumberStepper label={t("lab.g.reps")} value={0} onChange={() => {}} unit={t("lab.g.reps.unit")} disabled />
            </div>
          </Section>

          <Section title={t("lab.g.inputs")}>
            <div className="flex flex-col gap-4">
              <Input label={t("lab.g.gymName")} name="gym" autoComplete="off" placeholder={t("lab.g.gymName.placeholder")} />
              <Input
                label={t("lab.g.email")}
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                hint={t("lab.g.email.hint")}
                error={email.includes("@") ? undefined : t("lab.g.email.error")}
              />
              <Input label={t("lab.g.note")} name="note" autoComplete="off" disabled defaultValue="—" />
            </div>
          </Section>

          <Section title={t("lab.g.selection")}>
            <Row label={t("readiness.sleep")}>
              <SegmentedControl
                className="w-full max-w-sm"
                size="lg"
                label={t("readiness.sleep")}
                value={sleep}
                onChange={setSleep}
                options={[
                  { value: 1, label: t("readiness.sleep.1") },
                  { value: 2, label: t("readiness.sleep.2") },
                  { value: 3, label: t("readiness.sleep.3") },
                ]}
              />
            </Row>
            <Row label={t("lab.g.chips")}>
              {EQUIPMENT.map((item) => (
                <Chip
                  key={item.id}
                  icon={item.icon}
                  selected={chips.includes(item.id)}
                  onClick={() => setChips((current) => (current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id]))}
                >
                  {t(item.label)}
                </Chip>
              ))}
              <Chip disabled icon={<Cog />}>
                {t("lab.g.disabled")}
              </Chip>
            </Row>
            <Row>
              <Tag tone="accent">{t("muscle.chest")}</Tag>
              <Tag>{t("muscle.side_delts")}</Tag>
              <Tag tone="success">{t("today.day.done")}</Tag>
              <Tag tone="info">{t("today.day.planned")}</Tag>
              <Tag tone="danger">{t("sync.problem")}</Tag>
            </Row>
            <div className="mt-2 max-w-sm divide-y divide-border">
              <Toggle label={t("lab.g.toggle.rest")} hint={t("lab.g.toggle.rest.hint")} checked={sound} onChange={setSound} />
              <Toggle label={t("lab.g.toggle.off")} checked={false} onChange={() => {}} disabled />
            </div>
          </Section>

          <Section title={t("lab.g.tabs")}>
            <Tabs
              label={t("lab.g.tabs")}
              items={[
                { id: "steps", label: t("lab.g.tab.steps"), content: <p>{t("lab.g.tab.steps.body")}</p> },
                { id: "mistakes", label: t("lab.g.tab.mistakes"), content: <p>{t("lab.g.tab.mistakes.body")}</p> },
                { id: "history", label: t("lab.g.tab.history"), content: <p>{t("lab.g.tab.history.body")}</p> },
              ]}
            />
          </Section>

          <Section title={t("lab.g.sync")}>
            <Row>
              <SyncBadge state="local" />
              <SyncBadge state="synced" />
              <SyncBadge state="problem" onClick={() => toast.show({ message: t("lab.g.toast.error"), tone: "danger" })} />
            </Row>
          </Section>

          <Section title={t("lab.g.progress")}>
            <Row>
              <ProgressRing value={0.42} label={t("lab.g.progress.sets")} size={7}>
                <span className="font-display text-2xl font-extrabold">
                  <bdi data-num="" dir="ltr">
                    8/19
                  </bdi>
                </span>
                <span className="mt-1 text-xs text-muted">{t("today.sets")}</span>
              </ProgressRing>
              <ProgressRing value={0.75} label={t("lab.g.progress.rest")} size={5} tone="success">
                <span className="font-display text-xl font-extrabold">
                  <bdi data-num="" dir="ltr">
                    1:05
                  </bdi>
                </span>
              </ProgressRing>
              <ProgressRing value={1} label={t("lab.g.progress.sets")} size={3.5} thickness={14} tone="success" />
              <ProgressRing value={0} label={t("lab.g.progress.sets")} size={3.5} thickness={14} />
            </Row>
          </Section>

          <Section title={t("lab.g.overlays")}>
            <Row>
              <Button variant="secondary" onClick={() => setSheet(true)}>
                {t("lab.g.openSheet")}
              </Button>
              <Button variant="secondary" onClick={() => setDialog(true)}>
                {t("lab.g.openDialog")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => toast.show({ message: t("lab.g.toast.saved"), tone: "success", action: { label: t("action.undo"), onClick: () => {} } })}
              >
                {t("lab.g.showToast")}
              </Button>
              <Button variant="secondary" onClick={() => toast.show({ message: t("lab.g.toast.error"), tone: "danger" })}>
                {t("lab.g.showError")}
              </Button>
            </Row>
          </Section>

          <Section title={t("lab.g.skeleton")}>
            <SkeletonGroup className="flex items-center gap-3">
              <Skeleton className="size-14 rounded-lg" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-8 w-16 rounded-full" />
            </SkeletonGroup>
          </Section>

          <Section title={t("lab.g.empty")}>
            <Surface tone="flat" padding="none">
              <EmptyState
                icon={<ClipboardList />}
                title={t("lab.g.empty.title")}
                body={t("lab.g.empty.body")}
                headingLevel={3}
                action={<Button iconStart={<CalendarDays />}>{t("lab.g.empty.action")}</Button>}
              />
            </Surface>
          </Section>
        </div>
      </main>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={t("lab.g.sheet.title")}
        footer={
          <Button size="lg" fullWidth onClick={() => setSheet(false)}>
            {t("action.save")}
          </Button>
        }
      >
        <p className="text-muted">{t("lab.g.sheet.body")}</p>
      </Sheet>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        alert
        title={t("lab.g.dialog.title")}
        description={t("lab.g.dialog.body")}
        actions={
          <>
            <Button variant="ghost" onClick={() => setDialog(false)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" iconStart={<Trash2 />} onClick={() => setDialog(false)}>
              {t("action.delete")}
            </Button>
          </>
        }
      />
    </>
  );
}
