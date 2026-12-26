import { PARTNER_RULES, partnerSchemas } from "@/lib/partner";
import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/** تغيير ما أشاركه أنا في رابط قائم. */
export function PATCH(request: Request) {
  return userRoute("partner/link", request, PARTNER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, partnerSchemas.setShares);
    if ("response" in body) return body.response;
    const s = body.data.shares;
    return rpcResponse(await supabase.rpc("partner_set_shares", { p_link: body.data.linkId, p_today: s.today, p_streak: s.streak, p_summary: s.summary, p_prs: s.prs }));
  });
}

/** إنهاء الرابط: فوري ومن أي طرف. */
export function DELETE(request: Request) {
  return userRoute("partner/link", request, PARTNER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, partnerSchemas.endLink);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("partner_end_link", { p_link: body.data.linkId }));
  });
}
