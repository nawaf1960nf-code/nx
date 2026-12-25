import { z } from "zod";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { emailSchema, uuidSchema } from "@/lib/auth/schemas";
import { serverEnv } from "@/lib/env/server";
import { deleteAccount } from "@/lib/server/account-ops";
import { fail, ok, readJson } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";
import { getAdminSupabase } from "@/lib/supabase/admin";

const disableSchema = z.object({ disabled: z.boolean() });
const deleteSchema = z.object({ confirmEmail: emailSchema });

type Ctx = { params: Promise<{ id: string }> };

/** تعطيل/تفعيل حساب: علم في القاعدة (يقطع البيانات فورًا عبر RLS) + حظر الدخول في Auth. مسجَّل في التدقيق. */
export function POST(request: Request, ctx: Ctx) {
  return ownerRoute("admin/accounts/disable", request, RATE_RULES.adminWrite, async ({ supabase, user }) => {
    const id = uuidSchema.safeParse((await ctx.params).id);
    if (!id.success) return fail("bad_request", 400);
    if (id.data === user.id) return fail("forbidden", 403);
    const body = await readJson(request, disableSchema);
    if ("response" in body) return body.response;
    const { error } = await supabase.rpc("admin_set_account_disabled", { p_user: id.data, p_disabled: body.data.disabled });
    if (error) return fail(error.code === "42501" ? "not_found" : "server", error.code === "42501" ? 404 : 502);
    const admin = getAdminSupabase();
    let authBlocked = false;
    if (admin) {
      // 100 سنة = حظر دائم حتى يُرفع. يمنع الدخول وتجديد الجلسة.
      const res = await admin.auth.admin.updateUserById(id.data, { ban_duration: body.data.disabled ? "876000h" : "none" });
      authBlocked = !res.error;
    }
    return ok({ disabled: body.data.disabled, authUpdated: authBlocked });
  });
}

/** حذف حساب نهائيًا. التأكيد: المالك يكتب إيميل الحساب المستهدف كاملًا. لا يُحذف مالك من هنا. */
export function DELETE(request: Request, ctx: Ctx) {
  return ownerRoute("admin/accounts/delete", request, RATE_RULES.adminWrite, async ({ user }) => {
    const id = uuidSchema.safeParse((await ctx.params).id);
    if (!id.success) return fail("bad_request", 400);
    if (id.data === user.id) return fail("forbidden", 403);
    const body = await readJson(request, deleteSchema);
    if ("response" in body) return body.response;
    const admin = getAdminSupabase();
    if (!admin) return fail("not_configured", 503);
    const target = await admin.auth.admin.getUserById(id.data);
    if (target.error || !target.data.user) return fail("not_found", 404);
    const email = target.data.user.email?.toLowerCase() ?? "";
    if (email === "" || email !== body.data.confirmEmail) return fail("confirm_mismatch", 422, { fields: { confirmEmail: "confirm_mismatch" } });
    if (serverEnv().ownerEmails.includes(email)) return fail("forbidden", 403);
    const result = await deleteAccount(admin, { targetId: id.data, actorId: user.id, action: "account.delete" });
    if (result !== "ok") return fail("server", 502);
    return ok({ deleted: true });
  });
}
