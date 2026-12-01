import { beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "@/db/client";
import { can } from "@/lib/roles";
import { rateLimit, resetRateLimits } from "@/lib/ratelimit";

describe("roles", () => {
  it("lets every member ask and upload", () => {
    for (const r of ["owner", "admin", "member"] as const) {
      expect(can(r, "ask")).toBe(true);
      expect(can(r, "upload")).toBe(true);
    }
  });
  it("restricts deleting and member management", () => {
    expect(can("member", "delete_document")).toBe(false);
    expect(can("admin", "delete_document")).toBe(true);
    expect(can("member", "manage_members")).toBe(false);
    expect(can("admin", "grant_owner")).toBe(false);
    expect(can("owner", "grant_owner")).toBe(true);
  });
  it("denies everything without a role", () => {
    expect(can(undefined, "ask")).toBe(false);
    expect(can(null, "upload")).toBe(false);
  });
});

describe("rateLimit", () => {
  beforeEach(resetRateLimits);
  it("blocks after the limit and recovers when the window passes", () => {
    for (let i = 0; i < 3; i++) expect(rateLimit("u", 3, 1000, 100 + i).ok).toBe(true);
    const blocked = rateLimit("u", 3, 1000, 500);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(rateLimit("u", 3, 1000, 1200).ok).toBe(true);
  });
  it("tracks keys separately", () => {
    expect(rateLimit("a", 1, 1000, 0).ok).toBe(true);
    expect(rateLimit("b", 1, 1000, 0).ok).toBe(true);
    expect(rateLimit("a", 1, 1000, 1).ok).toBe(false);
  });
});

describe("databaseUrl", () => {
  it("prefers DATABASE_URL", () => {
    expect(databaseUrl({ DATABASE_URL: "postgres://x/y", DB_HOST: "h" })).toBe("postgres://x/y");
  });
  it("builds a URL from parts and escapes the password", () => {
    expect(databaseUrl({ DB_HOST: "db.internal", DB_USER: "app", DB_PASSWORD: "p@ss/word:1" })).toBe(
      "postgres://app:p%40ss%2Fword%3A1@db.internal:5432/cairn",
    );
  });
  it("returns undefined when nothing is configured", () => {
    expect(databaseUrl({})).toBeUndefined();
  });
});
