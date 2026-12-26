import { rpcResponse } from "@/lib/partner/server";
import { readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { TRAINER_RULES, trainerSchemas } from "@/lib/trainer";

export function POST(request: Request) {
  return userRoute("trainer/comment", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.comment);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_add_comment", { p_link: body.data.linkId, p_session: body.data.sessionId, p_body: body.data.body }));
  });
}

export function DELETE(request: Request) {
  return userRoute("trainer/comment", request, TRAINER_RULES.write, async ({ supabase }) => {
    const body = await readJson(request, trainerSchemas.deleteComment);
    if ("response" in body) return body.response;
    return rpcResponse(await supabase.rpc("trainer_delete_comment", { p_comment: body.data.commentId }));
  });
}
