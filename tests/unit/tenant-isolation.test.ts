import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createMemoryDb, createPostgresDb } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { localEmbedder } from "@/lib/embeddings";
import {
  EmailTakenError,
  ForbiddenError,
  NotFoundError,
  addDocument,
  addMemberByEmail,
  createUserWithWorkspace,
  deleteDocument,
  getMembership,
  listMemberships,
  listDocuments,
  listMembers,
  logQa,
  recentQa,
  searchChunks,
  verifyCredentials,
} from "@/lib/repo";

type Handle = Awaited<ReturnType<typeof createMemoryDb>>;

/**
 * Runs against embedded Postgres (PGlite) by default. Set TEST_DATABASE_URL to a disposable Postgres
 * with pgvector to run the same suite against a real server (CI does this).
 */
async function createTestDb(): Promise<Handle> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return createMemoryDb();
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url });
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await pool.end();
  return createPostgresDb(url);
}
let h: Handle;
let a: { userId: string; tenantId: string };
let b: { userId: string; tenantId: string };

beforeAll(async () => {
  h = await createTestDb();
  a = await createUserWithWorkspace(h.db, { email: "Ada@Acme.test", name: "Ada", password: "correct horse 1", workspaceName: "Acme" });
  b = await createUserWithWorkspace(h.db, { email: "bob@beta.test", name: "Bob", password: "battery staple 2", workspaceName: "Beta" });
  await addDocument(h.db, { ...a, title: "Acme refunds", content: "Acme refunds are processed within 5 business days.", embedder: localEmbedder });
  await addDocument(h.db, { ...b, title: "Beta secrets", content: "Beta's launch codename is Falcon. Refunds take 30 days at Beta.", embedder: localEmbedder });
});
afterAll(() => h.close());

describe("accounts", () => {
  it("normalises email and rejects duplicates", async () => {
    await expect(createUserWithWorkspace(h.db, { email: " ada@acme.test ", name: "x", password: "whatever123", workspaceName: "x" })).rejects.toBeInstanceOf(EmailTakenError);
  });
  it("verifies passwords and rejects wrong ones and unknown emails", async () => {
    expect((await verifyCredentials(h.db, "ada@acme.test", "correct horse 1"))?.id).toBe(a.userId);
    expect(await verifyCredentials(h.db, "ada@acme.test", "nope")).toBeNull();
    expect(await verifyCredentials(h.db, "ghost@acme.test", "nope")).toBeNull();
  });
  it("makes the creator the owner", async () => {
    expect(await getMembership(h.db, a.userId)).toMatchObject({ tenantId: a.tenantId, role: "owner", tenantName: "Acme" });
  });
  it("honours a preferred workspace only if the user is a member of it", async () => {
    await addMemberByEmail(h.db, a.tenantId, "bob@beta.test", "member");
    expect((await listMemberships(h.db, b.userId)).map((m) => m.tenantName)).toEqual(["Acme", "Beta"]);
    expect((await getMembership(h.db, b.userId, a.tenantId))?.tenantName).toBe("Acme");
    const stranger = await createUserWithWorkspace(h.db, { email: "sam@solo.test", name: "Sam", password: "solo password 99", workspaceName: "Solo" });
    expect((await getMembership(h.db, stranger.userId, a.tenantId))?.tenantName).toBe("Solo");
  });
  it("adds members by email and updates their role", async () => {
    await addMemberByEmail(h.db, a.tenantId, "bob@beta.test", "member");
    expect((await listMembers(h.db, a.tenantId)).map((m) => [m.email, m.role])).toEqual([["ada@acme.test", "owner"], ["bob@beta.test", "member"]]);
    await addMemberByEmail(h.db, a.tenantId, "bob@beta.test", "admin");
    expect((await listMembers(h.db, a.tenantId)).find((m) => m.email === "bob@beta.test")?.role).toBe("admin");
    await expect(addMemberByEmail(h.db, a.tenantId, "nobody@x.test", "member")).rejects.toBeInstanceOf(NotFoundError);
  });
  it("stops admins from touching owners and owners from demoting themselves", async () => {
    const admin = { userId: b.userId, role: "admin" as const };
    const owner = { userId: a.userId, role: "owner" as const };
    await expect(addMemberByEmail(h.db, a.tenantId, "ada@acme.test", "member", admin)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addMemberByEmail(h.db, a.tenantId, "bob@beta.test", "owner", admin)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addMemberByEmail(h.db, a.tenantId, "ada@acme.test", "admin", owner)).rejects.toBeInstanceOf(ForbiddenError);
    await addMemberByEmail(h.db, a.tenantId, "bob@beta.test", "member", owner);
    expect((await listMembers(h.db, a.tenantId)).find((m) => m.email === "ada@acme.test")?.role).toBe("owner");
  });
});

describe("row level security", () => {
  it("a query with no WHERE clause only returns the current tenant's rows", async () => {
    const rows = await withTenant(h.db, a.tenantId, (tx) => tx.execute(sql`SELECT title FROM documents`));
    expect(rows.rows.map((r) => r.title)).toEqual(["Acme refunds"]);
  });
  it("cannot read another tenant's row even by primary key", async () => {
    const [bDoc] = await listDocuments(h.db, b.tenantId);
    const rows = await withTenant(h.db, a.tenantId, (tx) => tx.execute(sql`SELECT id FROM documents WHERE id = ${bDoc!.id}`));
    expect(rows.rows).toHaveLength(0);
  });
  it("cannot insert a row for another tenant", async () => {
    await expect(
      withTenant(h.db, a.tenantId, (tx) =>
        tx.execute(sql`INSERT INTO documents (tenant_id, title, content) VALUES (${b.tenantId}, 'planted', 'x')`),
      ),
    ).rejects.toThrow();
  });
  it("cannot update or delete another tenant's rows", async () => {
    const c = await createUserWithWorkspace(h.db, { email: "cy@gamma.test", name: "Cy", password: "gamma pass 123", workspaceName: "Gamma" });
    await addDocument(h.db, { ...c, title: "Gamma notes", content: "Gamma only content.", embedder: localEmbedder });
    // Unfiltered writes as Gamma must touch Gamma's rows and nobody else's.
    await withTenant(h.db, c.tenantId, (tx) => tx.execute(sql`UPDATE documents SET title = 'hacked'`));
    await withTenant(h.db, c.tenantId, (tx) => tx.execute(sql`DELETE FROM chunks WHERE true`));
    expect((await listDocuments(h.db, c.tenantId))[0]).toMatchObject({ title: "hacked", chunkCount: 0 });
    const [aDoc] = await listDocuments(h.db, a.tenantId);
    const [bDoc] = await listDocuments(h.db, b.tenantId);
    expect(aDoc).toMatchObject({ title: "Acme refunds" });
    expect(aDoc!.chunkCount).toBeGreaterThan(0);
    expect(bDoc).toMatchObject({ title: "Beta secrets" });
    expect(bDoc!.chunkCount).toBeGreaterThan(0);
  });
  it("sees nothing when no tenant is set", async () => {
    const rows = await h.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE app_user`);
      return tx.execute(sql`SELECT * FROM documents`);
    });
    expect(rows.rows).toHaveLength(0);
  });
  it("the setting does not leak between transactions", async () => {
    await withTenant(h.db, a.tenantId, async () => {});
    const rows = await h.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE app_user`);
      return tx.execute(sql`SELECT * FROM chunks`);
    });
    expect(rows.rows).toHaveLength(0);
  });
  it("rejects a malformed tenant id before touching the database", async () => {
    await expect(withTenant(h.db, "1' OR '1'='1", async () => 1)).rejects.toThrow("invalid tenant id");
  });
});

describe("retrieval", () => {
  it("never returns another tenant's text, even for a query that matches it exactly", async () => {
    const q = (await localEmbedder.embed(["what is the launch codename Falcon"]))[0]!;
    const hits = await searchChunks(h.db, a.tenantId, localEmbedder, q);
    expect(hits.every((s) => !s.snippet.includes("Falcon"))).toBe(true);
    const mine = await searchChunks(h.db, b.tenantId, localEmbedder, q);
    expect(mine[0]?.snippet).toContain("Falcon");
  });
  it("finds the right passage and numbers the sources", async () => {
    const q = (await localEmbedder.embed(["how long do refunds take"]))[0]!;
    const hits = await searchChunks(h.db, a.tenantId, localEmbedder, q);
    expect(hits[0]).toMatchObject({ n: 1, title: "Acme refunds" });
  });
  it("only compares vectors from the same embedder", async () => {
    const q = (await localEmbedder.embed(["refunds"]))[0]!;
    expect(await searchChunks(h.db, a.tenantId, { ...localEmbedder, id: "other" }, q)).toEqual([]);
  });
});

describe("documents and history", () => {
  it("deletes only within the tenant and cascades chunks", async () => {
    const { documentId } = await addDocument(h.db, { ...a, title: "temp", content: "Temporary note about parking.", embedder: localEmbedder });
    expect(await deleteDocument(h.db, b.tenantId, documentId)).toBe(false);
    expect(await deleteDocument(h.db, a.tenantId, documentId)).toBe(true);
    expect((await listDocuments(h.db, a.tenantId)).some((d) => d.id === documentId)).toBe(false);
  });
  it("rejects an empty document", async () => {
    await expect(addDocument(h.db, { ...a, title: "e", content: "   ", embedder: localEmbedder })).rejects.toThrow("empty");
  });
  it("logs questions per tenant", async () => {
    await logQa(h.db, { ...a, question: "q?", answer: "a", sources: [] });
    expect((await recentQa(h.db, a.tenantId)).map((r) => r.question)).toEqual(["q?"]);
    expect(await recentQa(h.db, b.tenantId)).toEqual([]);
  });
});
