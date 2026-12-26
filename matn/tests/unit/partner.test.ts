import { describe, expect, it } from "vitest";
import {
  clampOffset, codeFromHash, formatInviteCode, hoursLeft, INVITE_ALPHABET, inviteCodeSchema, inviteLink, inviteState, isInviteCode, normalizeInviteCode, partnerSchemas,
} from "@/lib/partner";

const CODE = "ABCD2345WXYZ";

describe("invite code format", () => {
  it("alphabet has 32 unambiguous symbols (no I, O, 0, 1)", () => {
    expect(INVITE_ALPHABET).toHaveLength(32);
    expect(new Set(INVITE_ALPHABET).size).toBe(32);
    expect(INVITE_ALPHABET).not.toMatch(/[IO01]/);
  });

  it("normalizes what people type and formats for display, without correcting characters", () => {
    expect(normalizeInviteCode(" abcd-2345 wxyz ")).toBe(CODE);
    expect(normalizeInviteCode("ＡＢＣＤ２３４５ＷＸＹＺ")).toBe(CODE); // حروف بعرض كامل
    expect(formatInviteCode(CODE)).toBe("ABCD-2345-WXYZ");
    expect(isInviteCode(CODE)).toBe(true);
    expect(isInviteCode("ABCD2345WXY")).toBe(false);
    expect(isInviteCode("ABCD2345WXYO")).toBe(false); // O ليست من الأبجدية ولا تُحوَّل إلى 0
    expect(isInviteCode("ABCD2345WXY1")).toBe(false);
  });

  it("schema accepts typed variants and rejects everything else", () => {
    expect(inviteCodeSchema.parse("abcd-2345-wxyz")).toBe(CODE);
    for (const bad of ["", "ABCD", "ABCD2345WXYZA", "ABCD2345WXY!", "x".repeat(41), "ABCD2345WXYI"]) expect(inviteCodeSchema.safeParse(bad).success, bad).toBe(false);
    expect(inviteCodeSchema.safeParse(123).success).toBe(false);
  });

  it("the link carries the code in the fragment only, and only a well-formed fragment is read back", () => {
    const link = inviteLink("https://example.test", "/partner", "abcd-2345-wxyz");
    expect(link).toBe(`https://example.test/partner#code=${CODE}`);
    expect(new URL(link).search).toBe("");
    expect(codeFromHash(new URL(link).hash)).toBe(CODE);
    expect(codeFromHash("#code=abcd-2345-wxyz")).toBe(CODE);
    for (const bad of ["", "#", "#code=", "#code=ABCD", "#x=1&code=ABCD2345WXYZ", "#code=ABCD2345WXYZ&x=1", "#code=<script>"]) expect(codeFromHash(bad), bad).toBeNull();
  });
});

describe("invite lifecycle", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const expiresAt = "2026-12-27T12:00:00Z";

  it("open until used, revoked or expired; used and revoked are final", () => {
    expect(inviteState({ expiresAt }, now)).toBe("open");
    expect(inviteState({ expiresAt }, Date.parse(expiresAt) - 1)).toBe("open");
    expect(inviteState({ expiresAt }, Date.parse(expiresAt))).toBe("expired"); // لحظة الانتهاء نفسها منتهية
    expect(inviteState({ expiresAt, usedAt: "2026-12-26T13:00:00Z" }, now)).toBe("used");
    expect(inviteState({ expiresAt, revokedAt: "2026-12-26T13:00:00Z" }, now)).toBe("revoked");
    expect(inviteState({ expiresAt, usedAt: "2026-12-26T13:00:00Z", revokedAt: "2026-12-26T14:00:00Z" }, now)).toBe("used");
    expect(inviteState({ expiresAt: "garbage" }, now)).toBe("expired"); // تاريخ غير مفهوم = مغلق
  });

  it("hours left, rounded up, never negative", () => {
    expect(hoursLeft(expiresAt, now)).toBe(24);
    expect(hoursLeft(expiresAt, now + 60_000)).toBe(24); // 23 س 59 د ← 24
    expect(hoursLeft(expiresAt, now + 23.5 * 3_600_000)).toBe(1);
    expect(hoursLeft(expiresAt, now + 25 * 3_600_000)).toBe(0);
    expect(hoursLeft("garbage", now)).toBe(0);
  });
});

describe("request schemas", () => {
  const shares = { today: true, streak: false, summary: false, prs: false };
  const id = "00000000-0000-4000-8000-000000000001";

  it("the share list is fixed: no extra field can be requested", () => {
    expect(partnerSchemas.createInvite.safeParse({ shares }).success).toBe(true);
    expect(partnerSchemas.createInvite.safeParse({ shares: { ...shares, bodyWeight: true } }).success).toBe(false);
    expect(partnerSchemas.createInvite.safeParse({ shares: { ...shares, notes: true } }).success).toBe(false);
    expect(partnerSchemas.createInvite.safeParse({ shares: { today: "yes", streak: false, summary: false, prs: false } }).success).toBe(false);
    expect(partnerSchemas.createInvite.safeParse({ shares: { today: true } }).success).toBe(false);
    expect(partnerSchemas.setShares.safeParse({ linkId: id, shares, userId: id }).success).toBe(false); // لا يُرسل معرّف مستخدم
    expect(partnerSchemas.setShares.safeParse({ linkId: "1 or 1=1", shares }).success).toBe(false);
    expect(partnerSchemas.accept.parse({ code: "abcd 2345 wxyz", shares }).code).toBe(CODE);
  });

  it("timezone offset is clamped", () => {
    expect(clampOffset("180")).toBe(180);
    expect(clampOffset("-99999")).toBe(-720);
    expect(clampOffset("99999")).toBe(840);
    expect(clampOffset("abc")).toBe(0);
    expect(clampOffset(null)).toBe(0);
    expect(clampOffset("12.9")).toBe(12);
  });
});
