import { clampOffset, PARTNER_RULES } from "@/lib/partner";
import { rpcResponse } from "@/lib/partner/server";
import { userRoute } from "@/lib/server/guards";

/** صفحة الشريك: دعواتي المعلّقة، روابطي (ما أشاركه وما يشاركه الطرف الآخر)، وسجل المشاركة. */
export function GET(request: Request) {
  return userRoute("partner", request, PARTNER_RULES.read, async ({ supabase }) => {
    const offset = clampOffset(new URL(request.url).searchParams.get("offset"));
    return rpcResponse(await supabase.rpc("partner_overview", { p_offset_min: offset }));
  });
}
