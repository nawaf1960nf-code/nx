import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

/** قبل الموافقة: اسم المدرب صاحب الرمز فقط. لا ينشئ رابطًا ولا يستهلك الرمز. */
export function PUT(request: Request) {
  return userRoute("trainer/accept", request, TRAINER_RULES.accept, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.peek);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_peek_invite", { p_code: body.data.code }));
  });
}

/** موافقة العميل الصريحة (consent: true) بعد شاشة تسرد ما سيراه المدرب. */
export function POST(request: Request) {
  return userRoute("trainer/accept", request, TRAINER_RULES.accept, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.accept);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_accept_invite", { p_code: body.data.code, p_share_body_weight: body.data.shareBodyWeight }));
  });
}
