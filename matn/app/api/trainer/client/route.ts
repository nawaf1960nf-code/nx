import { z } from "zod";
import { rpcResponse } from "@/lib/partner/server";
import { fail } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES } from "@/lib/trainer";

/** ما وافق العميل أن يراه مدربه. القاعدة ترفض أي رابط ليس نشطًا أو لا يخص المنادي. */
export function GET(request: Request) {
  return userRoute("trainer/client", request, TRAINER_RULES.read, async ({ supabase }) => {
    const link = z.uuid().safeParse(new URL(request.url).searchParams.get("link"));
    if (!link.success) return fail("validation", 422);
    return rpcResponse(await supabase.rpc("trainer_client_view", { p_link: link.data }));
  });
}
