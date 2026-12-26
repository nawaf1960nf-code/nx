import { z } from "zod";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { exerciseOverrideSchema, parseYoutubeId } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";

const removeSchema = z.object({ exerciseId: exerciseOverrideSchema.shape.exerciseId });

/** تعديلات المالك على مكتبة التمارين: إخفاء، نص عربي، معرّف فيديو يوتيوب (تُفحص صيغته فقط؛ لا نخترع فيديوهات). */
export function GET(request: Request) {
  return ownerRoute("admin/exercises", request, RATE_RULES.adminRead, async ({ supabase }) => {
    const { data, error } = await supabase.from("exercise_overrides").select("exercise_id, data, updated_at").order("updated_at", { ascending: false }).limit(2000);
    if (error) return fail("server", 502);
    return ok({ overrides: (data ?? []).map((r) => ({ exerciseId: r.exercise_id, data: r.data, updatedAt: r.updated_at })) });
  });
}

export function PUT(request: Request) {
  return ownerRoute("admin/exercises", request, RATE_RULES.adminWrite, async ({ supabase }) => {
    const body = await readJson(request, exerciseOverrideSchema);
    if ("response" in body) return body.response;
    const data: Record<string, unknown> = {};
    if (body.data.hidden !== undefined) data.hidden = body.data.hidden;
    if (body.data.nameAr) data.nameAr = body.data.nameAr;
    if (body.data.instructionsAr) data.instructionsAr = body.data.instructionsAr;
    if (body.data.youtube !== undefined && body.data.youtube.trim() !== "") {
      const id = parseYoutubeId(body.data.youtube);
      if (!id) return fail("validation", 422, { fields: { youtube: "youtube_invalid" } });
      data.youtubeId = id;
    }
    if (Object.keys(data).length === 0) return fail("validation", 422, { fields: { form: "invalid" } });
    const { error } = await supabase.from("exercise_overrides").upsert({ exercise_id: body.data.exerciseId, data }, { onConflict: "exercise_id" });
    if (error) return fail(error.code === "23514" ? "validation" : "server", error.code === "23514" ? 422 : 502);
    return ok({ override: { exerciseId: body.data.exerciseId, data } });
  });
}

export function DELETE(request: Request) {
  return ownerRoute("admin/exercises", request, RATE_RULES.adminWrite, async ({ supabase }) => {
    const body = await readJson(request, removeSchema);
    if ("response" in body) return body.response;
    const { error } = await supabase.from("exercise_overrides").delete().eq("exercise_id", body.data.exerciseId);
    if (error) return fail("server", 502);
    return ok();
  });
}
