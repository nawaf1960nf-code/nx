import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

export function POST(request: Request) {
  return userRoute("trainer/invite", request, TRAINER_RULES.write, async ({ supabase }) => rpcResponse(await supabase.rpc("trainer_create_invite")));
}

export function DELETE(request: Request) {
  return userRoute("trainer/invite", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.revokeInvite);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_revoke_invite", { p_invite: body.data.inviteId }));
  });
}
