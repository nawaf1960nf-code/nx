import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dbReady, putRows, syncMeta } from "./helpers";
import { allRows, checkNarrow, collectProblems, cspViolations, expectNoSecrets, MASCULINE, P8_ENABLED, P8_USERS, p8Reset, p8Table, shots, signIn } from "./phase8-stub/helpers";

/** المدرب البشري بين متصفحين (مدرب + متدربة)، على بناء الحسابات مقابل tests/e2e/phase8-stub. طريقة التشغيل في رأس partner.spec.ts. */

const SHOTS = path.resolve(__dirname, "../../docs/screens/phase8");
mkdirSync(SHOTS, { recursive: true });

const apiText = async (page: Page, url: string) => JSON.stringify(await (await page.request.get(url)).json());

// برنامج سارة كما هو محفوظ على جهازها: برنامج كامل الشكل (القارئ يتجاهل البرنامج الناقص منذ إصلاح D-01)،
// بنفس معرّفات الأيام والبنود المزروعة لها على السيرفر، ومعه حقول نصية لا يجوز أن تصل للمدرب.
const PROGRAM = {
  id: "e2e-prog",
  version: 1,
  title: { ar: "برنامج سارة", en: "Sara's program" },
  summary: { ar: "SECRET-SUMMARY ملخص خاص", en: "" },
  audience: "any",
  goal: "general",
  level: "beginner",
  place: "gym",
  weeks: 4,
  daysPerWeek: 3,
  phases: [],
  days: [
    {
      id: "day-a",
      name: { ar: "اليوم أ", en: "Day A" },
      focus: [],
      estMinutes: 45,
      blocks: [
        {
          id: "b1",
          type: "straight",
          items: [
            { id: "it-bench", exerciseId: "barbell-bench-press-medium-grip", sets: 3, target: { kind: "reps", min: 6, max: 8 }, restSec: 120, alternativeIds: [], note: { ar: "SECRET-ITEM-NOTE كتفي يؤلمني", en: "" } },
            { id: "it-squat", exerciseId: "barbell-squat", sets: 3, target: { kind: "reps", min: 5, max: 5 }, restSec: 150, alternativeIds: [] },
          ],
        },
      ],
    },
  ],
  defaultWeek: ["day-a", null, "day-a", null, "day-a", null, null],
  source: "user",
};

test.describe("human trainer", () => {
  test.skip(!P8_ENABLED, "needs the phase 8 stub build (see the header of partner.spec.ts)");

  test("دعوة ← شاشة موافقة ← عرض السجل ← تعليق ← اقتراح يقبله العميل بلا مسح برنامجه ← وزن الجسم ← إلغاء فوري", async ({ browser }, info) => {
    test.setTimeout(300_000);
    const use = { ...info.project.use, baseURL: info.project.use.baseURL };
    const net = info.project.name === "mobile" ? 21 : 22;
    const origin = { origin: use.baseURL! };

    const coachCtx = await browser.newContext(use);
    const saraCtx = await browser.newContext(use);
    const coach = await signIn(coachCtx, P8_USERS.coach, { ip: `10.${net}.0.1` });
    await p8Reset(coach);
    const problemsC = collectProblems(coach);
    const sara = await signIn(saraCtx, P8_USERS.sara, { voice: "ar-f", ip: `10.${net}.0.2` });
    const problemsS = collectProblems(sara);

    /* المدرب يفعّل وضعه: لا يرى أحدًا بعد. */
    await coach.goto("/settings");
    await coach.getByTestId("settings-trainer").click();
    await expect(coach.getByTestId("trainer-screen")).toBeVisible();
    await coach.getByTestId("trainer-name").fill("كابتن خالد");
    await coach.getByTestId("trainer-enable").click();
    await expect(coach.getByTestId("trainer-display-name")).toContainText("كابتن خالد");
    await expect(coach.getByTestId("trainer-client")).toHaveCount(0);
    // وضع المدرب لا يرفع الصلاحية: لوحة المالك وواجهاتها تبقى 404.
    expect((await coachCtx.request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);
    expect((await coachCtx.request.get("/api/admin/accounts")).status()).toBe(404);
    await coach.getByTestId("trainer-invite-create").click();
    const code = await coach.getByTestId("invite-code").getAttribute("data-code");
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    await shots(coach, SHOTS, "trainer-invite", info.project.name);

    /* سارة: جهازها فيه برنامجها ووزنان للجسم. */
    await sara.goto("/trainer/mine");
    await expect(sara.getByTestId("mine-screen")).toBeVisible();
    await dbReady(sara);
    const me = P8_USERS.sara.id;
    await putRows(sara, "userPrograms", [{ ...syncMeta("0d000000-0000-4000-8000-000000000001", { userId: me }), program: PROGRAM, active: true, startedOn: "2026-12-01", weekOrder: null }]);
    await putRows(sara, "bodyMetrics", [
      { ...syncMeta("0d000000-0000-4000-8000-000000000002", { userId: me }), date: "2026-12-20", measuredAt: "2026-12-20T06:00:00.000Z", weightG: 61500, measurementsMm: { waist: 700 }, bodyFatPermille: 240, note: "SECRET-NOTE قياس" },
      { ...syncMeta("0d000000-0000-4000-8000-000000000003", { userId: me }), date: "2026-12-24", measuredAt: "2026-12-24T06:00:00.000Z", weightG: 61000, measurementsMm: {}, bodyFatPermille: null },
    ]);

    /* الرمز ← اسم المدرب فقط ← شاشة الموافقة. لا رابط قبل «أوافق». */
    await sara.getByTestId("trainer-accept-code").fill(code!);
    await sara.getByTestId("trainer-accept-check").click();
    const consent = sara.getByTestId("trainer-consent");
    await expect(consent).toBeVisible();
    await expect(sara.getByTestId("trainer-consent-name")).toHaveText("كابتن خالد");
    for (const text of ["البرنامج الحالي", "سجل التمارين", "الالتزام", "الأرقام القياسية", "سجل الدورة", "صور التقدم"]) await expect(consent).toContainText(text);
    await expect(consent.getByTestId("trainer-scope-weight")).toHaveCount(0);
    await expect(consent).not.toContainText(MASCULINE);
    expect(await p8Table(sara, "trainer_links")).toHaveLength(0);
    await shots(sara, SHOTS, "trainer-consent", info.project.name);
    await checkNarrow(sara, "/trainer/mine consent");
    // «لا أوافق»: لا رابط، والرمز لم يُستهلك.
    await sara.getByTestId("trainer-consent-cancel").click();
    expect(await p8Table(sara, "trainer_links")).toHaveLength(0);
    await coach.reload();
    await expect(coach.getByTestId("trainer-client")).toHaveCount(0);
    await sara.getByTestId("trainer-accept-check").click();
    // إن لم تظهر هنا: حد محاولات الرمز في المسار (لكل مستخدم بالساعة، في ذاكرة الخادم) امتلأ من تشغيلات سابقة؛ أعد تشغيل خادم الموقع.
    await expect(consent).toBeVisible();
    await sara.getByTestId("trainer-consent-agree").click();
    const mine = sara.getByTestId("my-trainer");
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("كابتن خالد");
    await expect(mine.getByTestId("my-trainer-weight")).toHaveAttribute("data-on", "false");
    const linkId = (await mine.getAttribute("data-link"))!;

    /* المدرب يرى المتدربة: الالتزام وآخر نشاط، ثم سجلها. */
    await coach.reload();
    const row = coach.getByTestId("trainer-client");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("سارة");
    await expect(row).toHaveAttribute("data-done28", "3");
    await shots(coach, SHOTS, "trainer-clients", info.project.name);
    await row.click();
    await expect(coach.getByTestId("client-name")).toHaveText("سارة");
    await expect(coach.getByTestId("client-adherence")).toHaveAttribute("data-done", "3");
    await expect(coach.getByTestId("client-adherence")).toHaveAttribute("data-planned", "3");
    await expect(coach.getByTestId("client-program")).toContainText("برنامج سارة");
    await expect(coach.getByTestId("client-session")).toHaveCount(3);
    await expect(coach.getByTestId("client-weights")).toHaveCount(0);
    const first = coach.getByTestId("client-session").first();
    await first.getByTestId("client-session-toggle").click();
    await expect(first.locator('[data-testid="client-set"][data-weight="62500"][data-reps="5"]')).toHaveCount(1);
    // ما يصل المدرب: لا ملاحظات ولا جاهزية ولا قياسات ولا إيميل، ولا وزن جسم (لم توافق عليه).
    let view = await apiText(coach, `/api/trainer/client?link=${linkId}`);
    expectNoSecrets(view, "client view");
    for (const word of ["body_weights", "note", "machine_label", "onboarding", "sara@matn.test", "القحطاني", "61500"]) expect(view.includes(word), word).toBe(false);
    // البرنامج يصل كمخطط بحقول محددة فقط (P8-01): لا ملخص ولا ملاحظات بنود ولا راحة ولا أي مفتاح آخر.
    const sent = (JSON.parse(view) as { program: { program: Record<string, unknown> } }).program.program;
    expect(Object.keys(sent).sort()).toEqual(["days", "daysPerWeek", "id", "title"]);
    for (const word of ["SECRET-SUMMARY", "SECRET-ITEM-NOTE", "SECRET-TIP", "SECRET-DAY-NOTE", "SECRET-EXTRA-KEY", "restSec", "alternativeIds", "summary", "extraFromDevice"]) expect(view.includes(word), word).toBe(false);
    await expect(coach.locator("main")).not.toContainText("SECRET");
    // مستخدم لم يوافق: لا يظهر، ومعرّف عشوائي = 404.
    expect((await coachCtx.request.get("/api/trainer/client?link=0e000000-0000-4000-8000-000000000009")).status()).toBe(404);
    expect((await apiText(coach, "/api/trainer")).includes("نورة")).toBe(false);

    /* تعليق على جلسة. */
    await first.getByTestId("client-comment-input").fill("شدّي الكتفين للخلف في الضغط. ممتاز.");
    await first.getByTestId("client-comment-send").click();
    await expect(first.getByTestId("client-comment")).toHaveCount(1);

    /* اقتراح: تعديل على البرنامج الحالي (الضغط 3 ← 4 مجموعات). */
    await coach.getByTestId("proposal-open").click();
    const bench = coach.locator('[data-testid="proposal-item"][data-item="it-bench"]');
    await expect(coach.getByTestId("proposal-send")).toHaveCount(0); // لا إرسال بلا أي تعديل
    await bench.getByTestId("proposal-sets").fill("4");
    await expect(bench).toHaveAttribute("data-changed", "true");
    await expect(coach.getByTestId("proposal-change-count")).toHaveAttribute("data-count", "1");
    await coach.getByTestId("proposal-title").fill("أسبوع أثقل");
    await coach.getByTestId("proposal-note").fill("نزيد مجموعة للضغط هذا الأسبوع.");
    await shots(coach, SHOTS, "trainer-proposal-editor", info.project.name);
    await checkNarrow(coach, "/trainer client");
    await coach.getByTestId("proposal-send").click();
    await expect(coach.locator('[data-testid="client-proposal"][data-status="pending"]')).toHaveCount(1);
    await shots(coach, SHOTS, "trainer-client", info.project.name);

    /* سارة ترى التعليق والاقتراح؛ برنامجها لم يتغير بعد. */
    await sara.reload();
    await expect(sara.getByTestId("my-comment")).toContainText("شدّي الكتفين");
    const proposal = sara.getByTestId("my-proposal").first();
    await expect(proposal).toHaveAttribute("data-status", "pending");
    await expect(proposal.getByTestId("my-proposal-change")).toHaveCount(1);
    await expect(proposal.getByTestId("my-proposal-change")).toContainText("3×6–8 → 4×6–8");
    let programs = await allRows(sara, "userPrograms");
    expect(programs).toHaveLength(1);
    expect(programs[0].active).toBe(true);
    await shots(sara, SHOTS, "trainer-mine", info.project.name);
    await expect(sara.locator("main")).not.toContainText(MASCULINE);

    /* القبول: برنامج جديد مفعَّل، والقديم يبقى (معطَّلًا، غير محذوف، بلا تعديل). */
    await proposal.getByTestId("my-proposal-accept").click();
    await expect(proposal.getByTestId("my-proposal-applied")).toBeVisible();
    programs = await allRows(sara, "userPrograms");
    expect(programs).toHaveLength(2);
    const old = programs.find((p) => p.id === "0d000000-0000-4000-8000-000000000001")!;
    expect(old.active).toBe(false);
    expect(old.deletedAt).toBeNull();
    expect(old.program).toEqual(PROGRAM);
    const fresh = programs.find((p) => p.id !== old.id)! as { active: boolean; startedOn: string; program: typeof PROGRAM & { source?: string } };
    expect(fresh.active).toBe(true);
    expect(fresh.startedOn).toBe("2026-12-01");
    expect(fresh.program.id).toMatch(/^coach-/);
    expect(fresh.program.days[0].blocks[0].items.map((i) => [i.id, i.sets])).toEqual([["it-bench", 4], ["it-squat", 3]]);
    expect((await p8Table(sara, "trainer_proposals")).map((p) => p.status)).toEqual(["accepted"]);

    /* اقتراح ثانٍ يُرفض: لا شيء يتغير محليًا. */
    await coach.reload();
    await coach.getByTestId("trainer-client").click();
    await expect(coach.locator('[data-testid="client-proposal"][data-status="accepted"]')).toHaveCount(1);
    await coach.getByTestId("proposal-open").click();
    await coach.getByTestId("proposal-base").selectOption({ index: 1 });
    await coach.getByTestId("proposal-title").fill("برنامج جاهز");
    await coach.getByTestId("proposal-send").click();
    await expect(coach.locator('[data-testid="client-proposal"][data-status="pending"]')).toHaveCount(1);
    await sara.reload();
    const second = sara.locator('[data-testid="my-proposal"][data-status="pending"]');
    await second.getByTestId("my-proposal-decline").click();
    await expect(sara.locator('[data-testid="my-proposal"][data-status="declined"]')).toHaveCount(1);
    expect(await allRows(sara, "userPrograms")).toHaveLength(2);

    /* وزن الجسم: مفتاح مستقل. تشغيله يرسل التاريخ والوزن فقط؛ إيقافه يمسح ما أُرسل. */
    await sara.getByTestId("my-trainer-weight").getByRole("switch").click();
    await expect(sara.getByTestId("my-trainer-weight")).toHaveAttribute("data-on", "true");
    await expect.poll(async () => (await p8Table(sara, "trainer_shared_weights")).length).toBe(2);
    const shared = JSON.stringify(await p8Table(sara, "trainer_shared_weights"));
    for (const word of ["700", "240", "SECRET", "waist"]) expect(shared.includes(word), word).toBe(false);
    await coach.reload();
    await coach.getByTestId("trainer-client").click();
    await expect(coach.getByTestId("client-weight")).toHaveCount(2);
    await expect(coach.locator('[data-testid="client-weight"][data-grams="61000"]')).toHaveCount(1);
    await sara.getByTestId("my-trainer-weight").getByRole("switch").click();
    await expect(sara.getByTestId("my-trainer-weight")).toHaveAttribute("data-on", "false");
    expect(await p8Table(sara, "trainer_shared_weights")).toHaveLength(0);
    view = await apiText(coach, `/api/trainer/client?link=${linkId}`);
    expect(view.includes("body_weights") || view.includes("61000")).toBe(false);

    /* سجل سارة: كل اطلاع وتعليق واقتراح. */
    await sara.reload();
    await expect(sara.getByTestId("my-trainer-log-row").first()).toBeVisible();
    const events = await sara.getByTestId("my-trainer-log-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-event")));
    for (const e of ["consented", "viewed", "comment_added", "proposal_created", "proposal_accepted", "proposal_declined", "consent_changed", "weights_shared"]) expect(events, e).toContain(e);
    await shots(sara, SHOTS, "trainer-mine-log", info.project.name);
    await checkNarrow(sara, "/trainer/mine");

    /* الإلغاء من العميل: المدرب يفقد الوصول فورًا. */
    await sara.getByTestId("my-trainer-end").click();
    await sara.getByTestId("my-trainer-end-confirm").click();
    await expect(sara.getByTestId("my-trainer")).toHaveCount(0);
    expect((await coachCtx.request.get(`/api/trainer/client?link=${linkId}`)).status()).toBe(404);
    expect((await coachCtx.request.post("/api/trainer/comment", { headers: origin, data: { linkId, sessionId: "0b000000-0000-4000-8000-000000000011", body: "بعد الإلغاء" } })).status()).toBe(404);
    expect((await apiText(coach, "/api/trainer")).includes("سارة")).toBe(false);
    await coach.getByTestId("client-back").click();
    await expect(coach.getByTestId("trainer-client")).toHaveCount(0);
    // البرنامج الذي قبلته يبقى عندها بعد الإلغاء.
    expect((await allRows(sara, "userPrograms")).filter((p) => p.active)).toHaveLength(1);

    expect(await cspViolations(coach)).toEqual([]);
    expect(await cspViolations(sara)).toEqual([]);
    expect(problemsC).toEqual([]);
    expect(problemsS).toEqual([]);
    await Promise.all([coachCtx.close(), saraCtx.close()]);
  });

  test("المدرب يغيّر اسمه ← المتدربة ترى التغيير في سجلها؛ ثم يوقف وضع المدرب ← تنتهي المتابعة فورًا ويظهر ذلك عندها", async ({ browser }, info) => {
    test.setTimeout(180_000);
    const use = { ...info.project.use, baseURL: info.project.use.baseURL };
    const net = info.project.name === "mobile" ? 23 : 24;
    const origin = { origin: use.baseURL! };
    const coachCtx = await browser.newContext(use);
    const saraCtx = await browser.newContext(use);
    const coach = await signIn(coachCtx, P8_USERS.coach, { ip: `10.${net}.0.1` });
    await p8Reset(coach);
    const problemsC = collectProblems(coach);
    const sara = await signIn(saraCtx, P8_USERS.sara, { voice: "ar-f", ip: `10.${net}.0.2` });
    const problemsS = collectProblems(sara);

    await coach.goto("/trainer");
    await coach.getByTestId("trainer-name").fill("كابتن خالد");
    await coach.getByTestId("trainer-enable").click();
    await coach.getByTestId("trainer-invite-create").click();
    const code = await coach.getByTestId("invite-code").getAttribute("data-code");
    await sara.goto("/trainer/mine");
    await sara.getByTestId("trainer-accept-code").fill(code!);
    await sara.getByTestId("trainer-accept-check").click();
    await sara.getByTestId("trainer-consent-agree").click();
    await expect(sara.getByTestId("my-trainer")).toContainText("كابتن خالد");

    // تاريخ غير موجود في مشاركة الوزن = 422 (كان 502)، ولا يُحفظ شيء.
    const linkId = (await sara.getByTestId("my-trainer").getAttribute("data-link"))!;
    expect((await saraCtx.request.patch("/api/trainer/mine", { headers: origin, data: { linkId, shareBodyWeight: true } })).status()).toBe(200);
    for (const date of ["2026-02-30", "2026-13-01", "0000-00-00"]) {
      expect((await saraCtx.request.put("/api/trainer/mine", { headers: origin, data: { linkId, rows: [{ date, weightG: 61000 }] } })).status(), date).toBe(422);
    }
    expect(await p8Table(sara, "trainer_shared_weights")).toHaveLength(0);
    // إيقاف وضع المدرب بلا تأكيد صريح مرفوض.
    expect((await coachCtx.request.delete("/api/trainer", { headers: origin, data: {} })).status()).toBe(422);

    // اسم بعلامة اتجاه أو محرف عديم العرض يُرفض (من المسار ومن القاعدة)، والاسم عند المتدربة لا يتغير.
    for (const bad of ["دعم مَتن \u202e", "كابتن\u200b خالد", "كابتن\u200f خالد"]) {
      expect((await coachCtx.request.post("/api/trainer", { headers: origin, data: { name: bad } })).status(), bad).toBe(422);
    }
    // تغيير عادي: يُقبل ويُسجَّل عند المتدربة بالاسمين.
    const renamed = await coachCtx.request.post("/api/trainer", { headers: origin, data: { name: "كابتن خالد العمري" } });
    expect((await renamed.json()).status).toBe("ok");
    await sara.reload();
    await expect(sara.getByTestId("my-trainer")).toContainText("كابتن خالد العمري");
    const renameRow = sara.locator('[data-testid="my-trainer-log-row"][data-event="trainer_renamed"]');
    await expect(renameRow).toHaveCount(1);
    await expect(renameRow.getByTestId("my-trainer-renamed-to")).toHaveText("كابتن خالد العمري");
    await expect(renameRow).toContainText("كابتن خالد");
    await shots(sara, SHOTS, "trainer-mine-renamed", info.project.name);

    // إيقاف وضع المدرب: تأكيد صريح، ثم تنتهي كل الروابط.
    await coach.reload();
    await expect(coach.getByTestId("trainer-client")).toHaveCount(1);
    await coach.getByTestId("trainer-disable").click();
    await expect(coach.getByTestId("trainer-disable-confirm")).toBeVisible();
    await shots(coach, SHOTS, "trainer-disable", info.project.name);
    await coach.getByTestId("trainer-disable-confirm").click();
    await expect(coach.getByTestId("trainer-enable")).toBeVisible();
    await expect(coach.getByTestId("trainer-client")).toHaveCount(0);
    expect(await p8Table(coach, "trainer_profiles")).toHaveLength(0);
    expect(await p8Table(coach, "trainer_invites")).toHaveLength(0);
    expect((await p8Table(coach, "trainer_links")).every((l) => l.ended_at !== null)).toBe(true);
    await sara.reload();
    await expect(sara.getByTestId("my-trainer")).toHaveCount(0);
    await expect(sara.locator('[data-testid="my-trainer-log-row"][data-event="link_ended"]')).toHaveCount(1);
    await checkNarrow(coach, "/trainer disabled");

    expect(await cspViolations(coach)).toEqual([]);
    expect(await cspViolations(sara)).toEqual([]);
    expect(problemsC).toEqual([]);
    expect(problemsS).toEqual([]);
    await Promise.all([coachCtx.close(), saraCtx.close()]);
  });
});
