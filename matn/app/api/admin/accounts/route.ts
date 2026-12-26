import { z } from "zod";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { fail, ok } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";

const query = z.object({ offset: z.coerce.number().int().min(0).max(1_000_000).default(0), limit: z.coerce.number().int().min(1).max(200).default(100) });

/** قائمة الحسابات: الحقول الأساسية فقط، من دالة واحدة في القاعدة تتحقق من المالك بنفسها. */
export function GET(request: Request) {
  return ownerRoute("admin/accounts", request, RATE_RULES.adminRead, async ({ supabase }) => {
    const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return fail("bad_request", 400);
    const { data, error } = await supabase.rpc("admin_list_accounts", { p_limit: parsed.data.limit, p_offset: parsed.data.offset });
    if (error) return fail("server", 502);
    const rows = (data ?? []) as Record<string, unknown>[];
    return ok({
      accounts: rows.map((r) => ({
        id: r.id,
        email: r.email,
        fullName: r.full_name,
        phone: r.phone,
        role: r.role,
        disabledAt: r.disabled_at,
        createdAt: r.created_at,
        lastSeenAt: r.last_sign_in_at,
        emailConfirmed: r.email_confirmed,
      })),
      hasMore: rows.length >= parsed.data.limit,
    });
  });
}
