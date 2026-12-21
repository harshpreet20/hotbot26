import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { issueImpersonationToken, redeemImpersonationToken } from "@/lib/portalImpersonation";
import { belongsToPortalUser } from "@/lib/portalAuth";

describe("portal impersonation tokens", () => {
  const prev = process.env.INTERNAL_SECRET;
  beforeEach(() => { process.env.INTERNAL_SECRET = "test-secret-at-least-16-chars"; });
  afterEach(() => { process.env.INTERNAL_SECRET = prev; vi.useRealTimers(); });

  it("round-trips the client email once", () => {
    const t = issueImpersonationToken("client@example.com")!;
    expect(redeemImpersonationToken(t)).toBe("client@example.com");
    expect(redeemImpersonationToken(t)).toBeNull();
  });

  it("rejects a tampered token", () => {
    const t = issueImpersonationToken("client@example.com")!;
    const [p, s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ e: "other@example.com", x: Date.now() + 60_000, n: "x" })).toString("base64url");
    expect(redeemImpersonationToken(`${forged}.${s}`)).toBeNull();
    expect(redeemImpersonationToken(`${p}.AAAA`)).toBeNull();
  });

  it("rejects an expired token", () => {
    vi.useFakeTimers();
    const t = issueImpersonationToken("client@example.com")!;
    vi.advanceTimersByTime(61_000);
    expect(redeemImpersonationToken(t)).toBeNull();
  });

  it("refuses to issue without a configured secret", () => {
    delete process.env.INTERNAL_SECRET;
    expect(issueImpersonationToken("client@example.com")).toBeNull();
  });
});

describe("belongsToPortalUser", () => {
  const user = { clientId: "uuid-1", clientRef: "HBS-AAAAA", email: "a@x.com" };
  it("matches on ref, uuid or email", () => {
    expect(belongsToPortalUser(user, { clientId: "HBS-AAAAA" })).toBe(true);
    expect(belongsToPortalUser(user, { clientId: "uuid-1" })).toBe(true);
    expect(belongsToPortalUser(user, { clientEmail: "A@x.com" })).toBe(true);
  });
  it("never matches unassigned records", () => {
    expect(belongsToPortalUser({ ...user, clientRef: "" }, { clientId: "" })).toBe(false);
    expect(belongsToPortalUser(user, { clientId: "", clientEmail: "" })).toBe(false);
    expect(belongsToPortalUser(user, { clientId: "HBS-BBBBB" })).toBe(false);
  });
});
