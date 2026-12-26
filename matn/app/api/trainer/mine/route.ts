import { rpcResponse } from "@/lib/partner/server";
import { fail, readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

/** جهة العميل: مدربيّ، ما وافقت عليه، تعليقاتهم واقتراحاتهم، وسجل كل ما جرى. */
export function GET(request: Request) {
  return userRoute("trainer/mine", request, TRAINER_RULES.read, async ({ supabase }) => rpcResponse(await supabase.rpc("trainer_mine")));
}

/** تشغيل/إيقاف مشاركة وزن الجسم مع مدرب. الإيقاف يمسح ما أُرسل له فورًا. */
export function PATCH(request: Request) {
  return userRoute("trainer/mine", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.consent);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_set_consent", { p_link: body.data.linkId, p_share_body_weight: body.data.shareBodyWeight }));
  });
}

/** جهاز العميل يرسل آخر أوزانه (تاريخ + وزن فقط) لمدرب فعّل له المشاركة. */
export function PUT(request: Request) {
  return userRoute("trainer/mine", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.weights);
    if ("response" in body) return body.response;
    const rows = body.data.rows.map((r) => ({ date: r.date, weight_g: r.weightG }));
    const result = await supabase.rpc("trainer_share_weights", { p_link: body.data.linkId, p_rows: rows });
    // مدخل رفضته القاعدة (تاريخ خارج المدى مثلًا) خطأ من الطلب لا من السيرفر: 422 لا 502.
    if (!result.error && (result.data as { status?: unknown } | null)?.status === "invalid") return fail("validation", 422);
    return rpcResponse(result);
  });
}

/** إنهاء الرابط من أي طرف (العميل أو المدرب). */
export function DELETE(request: Request) {
  return userRoute("trainer/mine", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.endLink);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_end_link", { p_link: body.data.linkId }));
  });
}
