import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

/** المدرب يقترح برنامجًا (أساس + تعديلات). لا يُكتب شيء في بيانات العميل. */
export function POST(request: Request) {
  return userRoute("trainer/proposal", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.propose);
    if ("response" in body) return body.response;
    const d = body.data;
    return rpcResponse(await supabase.rpc("trainer_propose", { p_link: d.linkId, p_base: d.base, p_title: d.title, p_note: d.note, p_adjustments: d.adjustments }));
  });
}

/** المدرب يسحب اقتراحًا معلّقًا. */
export function DELETE(request: Request) {
  return userRoute("trainer/proposal", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.withdraw);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_withdraw_proposal", { p_proposal: body.data.proposalId }));
  });
}

/** قرار العميل. القبول يسجّل القرار فقط؛ جهاز العميل هو من ينشئ البرنامج الجديد محليًا. */
export function PATCH(request: Request) {
  return userRoute("trainer/proposal", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.decide);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_decide_proposal", { p_proposal: body.data.proposalId, p_accept: body.data.accept }));
  });
}
