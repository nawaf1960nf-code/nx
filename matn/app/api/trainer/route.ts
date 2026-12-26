import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

/** حالتي كمدرب: هل فعّلت الوضع، دعواتي، وعملائي (الالتزام وآخر نشاط فقط). */
export function GET(request: Request) {
  return userRoute("trainer", request, TRAINER_RULES.read, async ({ supabase }) => rpcResponse(await supabase.rpc("trainer_state")));
}

/** تفعيل وضع المدرب باسم يظهر للعملاء. لا يغيّر دور الحساب ولا يعطي أي وصول بلا موافقة عميل. */
export function POST(request: Request) {
  return userRoute("trainer", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.enable);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_enable", { p_name: body.data.name }));
  });
}

/** إيقاف وضع المدرب: كل روابطه النشطة تنتهي (ويُسجَّل ذلك عند كل عميل)، ودعواته واسمه تُحذف. */
export function DELETE(request: Request) {
  return userRoute("trainer", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.disable);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_disable"));
  });
}
