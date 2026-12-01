"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { getDb } from "@/db/client";
import { getEmbedder } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import { EmailTakenError, ForbiddenError, NotFoundError, addDocument, addMemberByEmail, createUserWithWorkspace, deleteDocument, listMemberships } from "@/lib/repo";
import { can } from "@/lib/roles";
import { TENANT_COOKIE, getCtx } from "@/lib/session";

export type FormState = { error?: string; ok?: string } | undefined;

const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  workspace: z.string().trim().min(2, "Workspace name needs at least 2 characters").max(60),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(10, "Password needs at least 10 characters").max(200),
});

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { db } = await getDb();
  try {
    await createUserWithWorkspace(db, { ...parsed.data, workspaceName: parsed.data.workspace });
  } catch (e) {
    if (e instanceof EmailTakenError) return { error: "An account with that email already exists." };
    throw e;
  }
  return loginAction(undefined, formData);
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await signIn("credentials", { email: formData.get("email"), password: formData.get("password"), redirectTo: "/app" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Wrong email or password." };
    throw e; // a successful sign-in redirects by throwing; let Next.js handle it
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}

const MAX_BYTES = 200_000;

export async function uploadDocumentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getCtx();
  if (!ctx || !can(ctx.role, "upload")) return { error: "You don't have permission to upload." };
  const file = formData.get("file");
  const pasted = String(formData.get("text") ?? "").trim();
  let title = String(formData.get("title") ?? "").trim();
  let content = pasted;
  if (file instanceof File && file.size > 0) {
    if (!/\.(txt|md)$/i.test(file.name)) return { error: "Only .txt and .md files are supported." };
    if (file.size > MAX_BYTES) return { error: "File is larger than 200 KB." };
    content = (await file.text()).trim();
    title ||= file.name.replace(/\.(txt|md)$/i, "");
  }
  if (!content) return { error: "Choose a file or paste some text." };
  if (content.length > MAX_BYTES) return { error: "Text is longer than 200,000 characters." };
  if (!title) return { error: "Give the document a title." };
  const { db } = await getDb();
  const started = Date.now();
  const r = await addDocument(db, { tenantId: ctx.tenantId, userId: ctx.userId, title: title.slice(0, 120), content, embedder: getEmbedder() });
  logger.info({ event: "document_added", tenantId: ctx.tenantId, userId: ctx.userId, chunks: r.chunks, ms: Date.now() - started }, "document added");
  revalidatePath("/app");
  return { ok: `Added "${title}" (${r.chunks} passages).` };
}

export async function deleteDocumentAction(formData: FormData) {
  const ctx = await getCtx();
  if (!ctx || !can(ctx.role, "delete_document")) redirect("/app");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const { db } = await getDb();
  await deleteDocument(db, ctx.tenantId, id.data);
  logger.info({ event: "document_deleted", tenantId: ctx.tenantId, userId: ctx.userId }, "document deleted");
  revalidatePath("/app");
}

export async function addMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getCtx();
  if (!ctx || !can(ctx.role, "manage_members")) return { error: "Only owners and admins can manage members." };
  const parsed = z.object({ email: z.string().trim().email("Enter a valid email"), role: z.enum(["owner", "admin", "member"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { db } = await getDb();
  try {
    await addMemberByEmail(db, ctx.tenantId, parsed.data.email, parsed.data.role, { userId: ctx.userId, role: ctx.role });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return { error: e.message };
    throw e;
  }
  revalidatePath("/app/team");
  return { ok: `${parsed.data.email} is now ${parsed.data.role}.` };
}

export async function switchWorkspaceAction(formData: FormData) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const id = z.string().uuid().safeParse(formData.get("tenantId"));
  if (id.success) {
    const { db } = await getDb();
    // Only workspaces the user belongs to can be selected; anything else is ignored.
    if ((await listMemberships(db, ctx.userId)).some((m) => m.tenantId === id.data)) {
      (await cookies()).set(TENANT_COOKIE, id.data, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
    }
  }
  redirect("/app");
}
