"use client";

import { Lock, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, Dialog, EmptyState, IconButton, Input, NumberStepper, Sheet, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { BodyMetric, ISODate, MeasurementSite } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { bodyTrend, fromMm, isSaneBodyWeight, liveMetrics, measurementTrends, MEASUREMENT_SITES, toMm, type LengthUnit } from "@/lib/progress";
import { parseDecimal, toGrams } from "@/lib/units";
import { isValidISODate } from "@/lib/workout/dates";
import { LineChart } from "./chart";
import { CoachLine, Delta, ProgressLoading, ProgressNav, Stat } from "./parts";
import { useFmt, useProgressData, type Fmt, type ProgressData } from "./use-progress-data";

const SITE_KEY: Record<MeasurementSite, "progress.site.waist" | "progress.site.chest" | "progress.site.hips" | "progress.site.thigh" | "progress.site.arm" | "progress.site.calf" | "progress.site.neck" | "progress.site.shoulders"> = {
  waist: "progress.site.waist",
  chest: "progress.site.chest",
  hips: "progress.site.hips",
  thigh: "progress.site.thigh",
  arm: "progress.site.arm",
  calf: "progress.site.calf",
  neck: "progress.site.neck",
  shoulders: "progress.site.shoulders",
};

/** حدود معقولة لأي محيط بالمليمتر؛ خارجها خطأ كتابة. */
const MM_MIN = 100;
const MM_MAX = 3000;

interface FormState {
  id: string | null;
  date: string;
  weight: number;
  sites: Partial<Record<MeasurementSite, string>>;
}

function MetricForm({ data, fmt, initial, onClose }: { data: ProgressData; fmt: Fmt; initial: FormState; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const lengthUnit: LengthUnit = data.unit === "kg" ? "cm" : "in";
  const lengthLabel = t(lengthUnit === "cm" ? "progress.unit.cm" : "progress.unit.in");
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<{ date?: string; weight?: string; sites: Partial<Record<MeasurementSite, string>> }>({ sites: {} });
  const [busy, setBusy] = useState(false);
  const [showMore, setShowMore] = useState(() => MEASUREMENT_SITES.some((s) => s !== "waist" && initial.sites[s]));

  const save = async () => {
    const next: typeof errors = { sites: {} };
    if (!isValidISODate(form.date) || form.date > data.today) next.date = t("progress.body.error.date");
    const weightG = toGrams(form.weight, data.unit);
    if (!isSaneBodyWeight(weightG)) next.weight = t("progress.body.error.weight");
    const measurementsMm: Partial<Record<MeasurementSite, number>> = {};
    for (const site of MEASUREMENT_SITES) {
      const raw = (form.sites[site] ?? "").trim();
      if (raw === "") continue;
      const value = parseDecimal(raw);
      const mm = value === null ? NaN : toMm(value, lengthUnit);
      if (!(mm >= MM_MIN && mm <= MM_MAX)) next.sites[site] = t("progress.body.error.measure");
      else measurementsMm[site] = mm;
    }
    setErrors(next);
    if (next.date || next.weight || Object.keys(next.sites).length > 0) return;
    setBusy(true);
    try {
      const repo = getRepo();
      if (form.id) {
        await repo.updateRecord("bodyMetrics", form.id, { date: form.date, weightG, measurementsMm });
      } else {
        // قياس اليوم يأخذ وقت تسجيله؛ قياس بتاريخ سابق يُثبَّت على ظهر ذلك اليوم.
        const [y, m, d] = form.date.split("-").map(Number);
        const measuredAt = form.date === data.today ? new Date().toISOString() : new Date(y, m - 1, d, 12).toISOString();
        await repo.createRecord("bodyMetrics", data.userId, { date: form.date, measuredAt, weightG, measurementsMm, bodyFatPermille: null });
      }
      toast.show({ tone: "success", message: t("progress.body.saved") });
      onClose();
    } catch {
      toast.show({ tone: "danger", message: t("progress.body.saveError") });
    } finally {
      setBusy(false);
    }
  };

  const siteInput = (site: MeasurementSite) => (
    <Input
      key={site}
      label={t("progress.body.siteLabel", { site: t(SITE_KEY[site]), unit: lengthLabel })}
      inputMode="decimal"
      dir="ltr"
      autoComplete="off"
      value={form.sites[site] ?? ""}
      onChange={(e) => setForm((f) => ({ ...f, sites: { ...f.sites, [site]: e.target.value } }))}
      error={errors.sites[site]}
      data-testid={`metric-${site}`}
    />
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(form.id ? "progress.body.edit" : "progress.body.add")}
      footer={
        <Button size="lg" fullWidth loading={busy} onClick={() => void save()} data-testid="metric-save">
          {busy ? t("action.saving") : t("action.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4" data-testid="metric-form">
        <Input label={t("progress.body.date")} type="date" max={data.today} value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} error={errors.date} data-testid="metric-date" />
        <div data-testid="metric-weight">
          <NumberStepper label={t("progress.body.weight")} value={form.weight} onChange={(weight) => setForm((f) => ({ ...f, weight }))} step={0.1} min={0} max={data.unit === "kg" ? 400 : 880} unit={fmt.unitLabel} />
          {errors.weight && (
            <p role="alert" className="mt-1.5 text-sm text-danger" data-testid="metric-weight-error">
              {errors.weight}
            </p>
          )}
        </div>
        {siteInput("waist")}
        {showMore ? (
          MEASUREMENT_SITES.filter((s) => s !== "waist").map(siteInput)
        ) : (
          <Button variant="ghost" iconStart={<Plus />} onClick={() => setShowMore(true)} data-testid="metric-more">
            {t("progress.body.more")}
          </Button>
        )}
        <p className="text-sm text-muted">{t("progress.body.optional")}</p>
      </div>
    </Sheet>
  );
}

export function BodyMetricsScreen() {
  const { t } = useT();
  const data = useProgressData();
  return (
    <div className="mx-auto max-w-5xl" data-testid="progress-body">
      <PageHeader title={t("progress.body.title")} />
      <ProgressNav />
      {data === undefined ? <ProgressLoading /> : <BodyMetricsBody data={data} />}
    </div>
  );
}

function BodyMetricsBody({ data }: { data: ProgressData }) {
  const { t, num } = useT();
  const toast = useToast();
  const fmt = useFmt(data.unit, data.library);
  const lengthUnit: LengthUnit = data.unit === "kg" ? "cm" : "in";
  const lengthLabel = t(lengthUnit === "cm" ? "progress.unit.cm" : "progress.unit.in");
  const trend = useMemo(() => bodyTrend(data.bodyMetrics), [data.bodyMetrics]);
  const measures = useMemo(() => measurementTrends(data.bodyMetrics), [data.bodyMetrics]);
  const rows = useMemo(() => liveMetrics(data.bodyMetrics).reverse(), [data.bodyMetrics]);
  const [form, setForm] = useState<FormState | null>(null);
  const [confirm, setConfirm] = useState<BodyMetric | null>(null);

  const openNew = () => setForm({ id: null, date: data.today, weight: trend.latest ? fmt.bodyWeightValue(trend.latest.weightG) : 0, sites: {} });
  const openEdit = (m: BodyMetric) => {
    const sites: FormState["sites"] = {};
    for (const s of MEASUREMENT_SITES) if (m.measurementsMm?.[s]) sites[s] = String(fromMm(m.measurementsMm[s] as number, lengthUnit));
    setForm({ id: m.id, date: m.date, weight: m.weightG ? fmt.bodyWeightValue(m.weightG) : 0, sites });
  };
  const remove = async (m: BodyMetric) => {
    setConfirm(null);
    try {
      await getRepo().softDelete("bodyMetrics", m.id);
      toast.show({
        tone: "neutral",
        message: t("progress.body.deleted"),
        action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("bodyMetrics", m.id) },
      });
    } catch {
      toast.show({ tone: "danger", message: t("progress.body.saveError") });
    }
  };

  const addButton = (
    <Button size="lg" iconStart={<Plus />} onClick={openNew} data-testid="metric-add">
      {t("progress.body.add")}
    </Button>
  );
  const signed = (grams: number) => num(fmt.bodyWeightValue(Math.abs(grams)) * Math.sign(grams), { maxFraction: 1, signed: true });
  const formDate = (d: ISODate) => fmt.day(d);

  return (
    <>
      {rows.length === 0 ? (
        <div data-testid="body-empty">
          <EmptyState icon={<Scale />} title={t("progress.body.empty.title")} body={t("progress.body.empty.body")} action={addButton} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start" data-testid="body-data">
          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t("progress.body.weightTitle")} data-testid="weight-card">
              {trend.latest ? (
                <>
                  <div className="flex flex-wrap gap-x-8 gap-y-3">
                    <Stat label={t("progress.body.latest")} testId="weight-latest" sub={formDate(trend.latest.date)}>
                      <span data-grams={trend.latest.weightG}>
                        <Delta text={fmt.bodyWeight(trend.latest.weightG)} />
                        <span className="ms-1.5 text-xl font-bold text-muted">{fmt.unitLabel}</span>
                      </span>
                    </Stat>
                    {trend.rate && (
                      <Stat label={t("progress.body.perWeek")} testId="weight-rate" sub={t("progress.body.perWeekPct", { pct: num(Math.abs(trend.rate.weeklyRatio) * 100, { maxFraction: 1 }) })}>
                        <span data-grams={trend.rate.weeklyChangeG}>
                          <Delta text={signed(trend.rate.weeklyChangeG)} />
                          <span className="ms-1.5 text-xl font-bold text-muted">{fmt.unitLabel}</span>
                        </span>
                      </Stat>
                    )}
                  </div>
                  {trend.points.length >= 2 ? (
                    <LineChart
                      className="mt-3"
                      testId="weight-chart"
                      title={t("progress.body.chartTitle")}
                      description={t("progress.body.chartDesc", { n: trend.points.length, first: fmt.bodyWeight(trend.averages[0].avgG), last: fmt.bodyWeight(trend.averages[trend.averages.length - 1].avgG), unit: fmt.unitLabel })}
                      line={trend.averages.map((a) => ({ date: a.date, value: fmt.bodyWeightValue(a.avgG) }))}
                      lineLabel={t("progress.body.smoothed")}
                      dots={trend.points.map((p) => ({ date: p.date, value: fmt.bodyWeightValue(p.weightG) }))}
                      dotsLabel={t("progress.body.raw")}
                      formatValue={(v) => num(v, { maxFraction: 1 })}
                      formatDate={formDate}
                      dateHeader={t("progress.col.date")}
                    />
                  ) : (
                    <p className="mt-3 text-muted" data-testid="weight-one">
                      {t("progress.body.onePoint")}
                    </p>
                  )}
                  <div className="mt-3" data-testid="weight-safety" data-too-fast={trend.rate?.tooFast ? "1" : "0"}>
                    {trend.rate ? (
                      <CoachLine tone={trend.rate.tooFast ? "danger" : "neutral"} testId="weight-reason">
                        {fmt.reason(trend.rate.reason)}
                      </CoachLine>
                    ) : (
                      <p className="text-sm text-muted" data-testid="weight-rate-pending">
                        {t("progress.body.ratePending")}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-muted">{t("progress.body.noWeight")}</p>
              )}
            </Card>

            <Card title={t("progress.body.entries")} data-testid="entries-card">
              <div className="mb-2">{addButton}</div>
              <ul className="flex flex-col divide-y divide-border" data-testid="metric-list">
                {rows.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 py-2" data-testid="metric-row" data-date={m.date} data-grams={m.weightG ?? ""}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-muted">{fmt.dayLong(m.date)}</span>
                      <span className="flex flex-wrap items-baseline gap-x-4">
                        {m.weightG !== null && m.weightG > 0 && (
                          <span className="font-display text-xl font-extrabold">
                            <Delta text={fmt.bodyWeight(m.weightG)} />
                            <span className="ms-1 text-sm font-medium text-muted">{fmt.unitLabel}</span>
                          </span>
                        )}
                        {m.measurementsMm?.waist ? (
                          <span className="text-muted">
                            {t("progress.site.waist")} <Num value={fromMm(m.measurementsMm.waist, lengthUnit)} maxFraction={1} /> {lengthLabel}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <IconButton label={t("progress.body.editRow", { date: fmt.day(m.date) })} icon={<Pencil />} onClick={() => openEdit(m)} data-testid="metric-edit" />
                    <IconButton label={t("progress.body.deleteRow", { date: fmt.day(m.date) })} icon={<Trash2 />} onClick={() => setConfirm(m)} data-testid="metric-delete" />
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t("progress.body.measures")} data-testid="measures-card">
              {measures.length === 0 ? (
                <p className="text-muted" data-testid="measures-empty">
                  {t("progress.body.measuresEmpty")}
                </p>
              ) : (
                <dl className="flex flex-col divide-y divide-border">
                  {measures.map((m) => (
                    <div key={m.site} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5" data-testid={`measure-${m.site}`} data-mm={m.latestMm}>
                      <dt className="text-muted">{t(SITE_KEY[m.site])}</dt>
                      <dd className="text-end">
                        <span className="font-display text-xl font-extrabold">
                          <Num value={fromMm(m.latestMm, lengthUnit)} maxFraction={1} />
                          <span className="ms-1 text-sm font-medium text-muted">{lengthLabel}</span>
                        </span>
                        {m.changeMm !== null && (
                          <span className="block text-sm text-muted">
                            {t("progress.body.sincePrev")} <Num value={fromMm(Math.abs(m.changeMm), lengthUnit) * Math.sign(m.changeMm)} maxFraction={1} signed />
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
            <p className="flex items-start gap-2 text-sm text-muted" data-testid="privacy-note">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{t("progress.body.private")}</span>
            </p>
          </div>
        </div>
      )}

      {form && <MetricForm key={form.id ?? "new"} data={data} fmt={fmt} initial={form} onClose={() => setForm(null)} />}
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        alert
        title={t("progress.body.deleteTitle")}
        description={t("progress.body.deleteBody")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" onClick={() => confirm && void remove(confirm)} data-testid="metric-delete-confirm">
              {t("action.delete")}
            </Button>
          </>
        }
      />
    </>
  );
}
