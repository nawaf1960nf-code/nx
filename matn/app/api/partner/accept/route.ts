import { PARTNER_RULES, partnerSchemas } from "@/lib/partner";
import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/** قبول دعوة برمزها. الرد لا يفرّق بين رمز خاطئ ومنتهٍ ومستعمل وملغى. */
export function POST(request: Request) {
  return userRoute("partner/accept", request, PARTNER_RULES.accept, async ({ supabase }) => {
    const body = await readJson(request, partnerSchemas.accept);
    if ("response" in body) return body.response;
    const s = body.data.shares;
    return rpcResponse(await supabase.rpc("partner_accept_invite", { p_code: body.data.code, p_today: s.today, p_streak: s.streak, p_summary: s.summary, p_prs: s.prs }));
  });
}
