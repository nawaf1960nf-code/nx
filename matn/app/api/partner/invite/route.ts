import { PARTNER_RULES, partnerSchemas } from "@/lib/partner";
import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/** دعوة جديدة: الرمز يظهر مرة واحدة في هذا الرد فقط (القاعدة تخزّن بصمته). */
export function POST(request: Request) {
  return userRoute("partner/invite", request, PARTNER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, partnerSchemas.createInvite);
    if ("response" in body) return body.response;
    const s = body.data.shares;
    return rpcResponse(await supabase.rpc("partner_create_invite", { p_today: s.today, p_streak: s.streak, p_summary: s.summary, p_prs: s.prs }));
  });
}

export function DELETE(request: Request) {
  return userRoute("partner/invite", request, PARTNER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, partnerSchemas.revokeInvite);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("partner_revoke_invite", { p_invite: body.data.inviteId }));
  });
}
