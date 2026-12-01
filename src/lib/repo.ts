import bcrypt from "bcryptjs";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { chunks, documents, memberships, qaLog, tenants, users } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { chunkText } from "./chunk";
import type { Embedder } from "./embeddings";
import type { Role } from "./roles";
import type { Source } from "./rag";

export class EmailTakenError extends Error {}
export class NotFoundError extends Error {}
export class ForbiddenError extends Error {}

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export async function createUserWithWorkspace(
  db: Db,
  input: { email: string; name: string; password: string; workspaceName: string },
) {
  const email = input.email.trim().toLowerCase();
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing.length) throw new EmailTakenError();
  const passwordHash = await bcrypt.hash(input.password, 10);
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ email, name: input.name, passwordHash }).returning();
    const [tenant] = await tx.insert(tenants).values({ name: input.workspaceName }).returning();
    await tx.insert(memberships).values({ userId: user!.id, tenantId: tenant!.id, role: "owner" });
    return { userId: user!.id, tenantId: tenant!.id };
  });
}

/** First GitHub sign-in creates the account and a personal workspace; later sign-ins reuse it. */
export async function upsertOAuthUser(db: Db, input: { email: string; name: string }) {
  const email = input.email.trim().toLowerCase();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return existing.id;
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ email, name: input.name }).returning();
    const [tenant] = await tx.insert(tenants).values({ name: `${input.name || email}'s workspace` }).returning();
    await tx.insert(memberships).values({ userId: user!.id, tenantId: tenant!.id, role: "owner" });
    return user!.id;
  });
}

export async function verifyCredentials(db: Db, emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  // Always run one bcrypt comparison so response time doesn't reveal whether the email exists.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  return user && user.passwordHash && ok ? user : null;
}

export async function listMemberships(db: Db, userId: string) {
  return db
    .select({ tenantId: memberships.tenantId, role: memberships.role, tenantName: tenants.name })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, userId))
    .orderBy(tenants.createdAt, tenants.id);
}

/**
 * The workspace the user is acting in. `preferredTenantId` (from the workspace switcher cookie) is
 * honoured only if the user really is a member; otherwise it falls back to their oldest workspace.
 */
export async function getMembership(db: Db, userId: string, preferredTenantId?: string | null) {
  const all = await listMemberships(db, userId);
  return all.find((m) => m.tenantId === preferredTenantId) ?? all[0] ?? null;
}

export async function listMembers(db: Db, tenantId: string) {
  return db
    .select({ userId: users.id, email: users.email, name: users.name, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, tenantId))
    .orderBy(users.email);
}

/**
 * Add someone to a workspace or change their role. Only owners may grant the owner role or change an
 * existing owner, and an owner can't demote themselves (so a workspace is never left without one).
 */
export async function addMemberByEmail(
  db: Db,
  tenantId: string,
  emailRaw: string,
  role: Role,
  actor?: { userId: string; role: Role },
) {
  const email = emailRaw.trim().toLowerCase();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new NotFoundError("No account with that email. Ask them to sign up first.");
  if (actor) {
    const [current] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.tenantId, tenantId)));
    if (actor.role !== "owner" && (role === "owner" || current?.role === "owner")) {
      throw new ForbiddenError("Only an owner can grant or change the owner role.");
    }
    if (current?.role === "owner" && role !== "owner" && actor.userId === user.id) {
      throw new ForbiddenError("Owners can't demote themselves. Make someone else an owner first.");
    }
  }
  await db
    .insert(memberships)
    .values({ userId: user.id, tenantId, role })
    .onConflictDoUpdate({ target: [memberships.userId, memberships.tenantId], set: { role } });
}

export async function addDocument(
  db: Db,
  p: { tenantId: string; userId: string; title: string; content: string; embedder: Embedder },
) {
  const parts = chunkText(p.content);
  if (!parts.length) throw new Error("Document is empty");
  const vectors = await p.embedder.embed(parts);
  return withTenant(db, p.tenantId, async (tx) => {
    const [doc] = await tx
      .insert(documents)
      .values({ tenantId: p.tenantId, title: p.title, content: p.content, createdBy: p.userId })
      .returning({ id: documents.id });
    await tx.insert(chunks).values(
      parts.map((content, ord) => ({
        tenantId: p.tenantId,
        documentId: doc!.id,
        ord,
        content,
        embedder: p.embedder.id,
        embedding: vectors[ord]!,
      })),
    );
    return { documentId: doc!.id, chunks: parts.length };
  });
}

export async function listDocuments(db: Db, tenantId: string) {
  return withTenant(db, tenantId, (tx) =>
    tx
      .select({
        id: documents.id,
        title: documents.title,
        createdAt: documents.createdAt,
        // Written out by hand: Drizzle drops table prefixes in a single-table select, which would make
        // `document_id = id` resolve to the chunks table's own id inside the subquery.
        chunkCount: sql<number>`(select count(*)::int from chunks c where c.document_id = documents.id)`,
      })
      .from(documents)
      .orderBy(desc(documents.createdAt)),
  );
}

export async function deleteDocument(db: Db, tenantId: string, documentId: string) {
  return withTenant(db, tenantId, async (tx) => {
    const gone = await tx.delete(documents).where(eq(documents.id, documentId)).returning({ id: documents.id });
    return gone.length > 0;
  });
}

export async function searchChunks(db: Db, tenantId: string, embedder: Embedder, queryVector: number[], k = 4): Promise<Source[]> {
  const literal = `[${queryVector.join(",")}]`;
  const rows = await withTenant(db, tenantId, (tx) =>
    tx
      .select({
        documentId: chunks.documentId,
        title: documents.title,
        ord: chunks.ord,
        snippet: chunks.content,
        score: sql<number>`1 - (${chunks.embedding} <=> ${literal}::vector)`,
      })
      .from(chunks)
      .innerJoin(documents, eq(documents.id, chunks.documentId))
      .where(eq(chunks.embedder, embedder.id))
      .orderBy(sql`${chunks.embedding} <=> ${literal}::vector`)
      .limit(k),
  );
  return rows.filter((r) => r.score >= embedder.minScore).map((r, i) => ({ ...r, n: i + 1 }));
}

export async function logQa(
  db: Db,
  p: { tenantId: string; userId: string; question: string; answer: string; sources: Source[] },
) {
  await withTenant(db, p.tenantId, (tx) =>
    tx.insert(qaLog).values({
      tenantId: p.tenantId,
      userId: p.userId,
      question: p.question,
      answer: p.answer,
      sources: p.sources.map((s) => ({ documentId: s.documentId, title: s.title, ord: s.ord })),
    }),
  );
}

export async function recentQa(db: Db, tenantId: string, limit = 5) {
  return withTenant(db, tenantId, (tx) =>
    tx.select({ id: qaLog.id, question: qaLog.question, createdAt: qaLog.createdAt }).from(qaLog).orderBy(desc(qaLog.createdAt)).limit(limit),
  );
}

