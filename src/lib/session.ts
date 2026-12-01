import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { getMembership } from "./repo";
import type { Role } from "./roles";

export const TENANT_COOKIE = "cairn_tenant";

export type Ctx = { userId: string; email: string; tenantId: string; tenantName: string; role: Role };

/**
 * Who is calling, and in which workspace with which role. The role is read from the database on
 * every call (not cached in the JWT) so removing someone or changing their role takes effect at once.
 */
export async function getCtx(): Promise<Ctx | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const { db } = await getDb();
  const preferred = (await cookies()).get(TENANT_COOKIE)?.value;
  const m = await getMembership(db, userId, preferred);
  if (!m) return null;
  return { userId, email: session.user.email ?? "", tenantId: m.tenantId, tenantName: m.tenantName, role: m.role };
}

/**
 * Like getCtx, but sends signed-out visitors to the login page. Every page calls this itself:
 * Next.js renders a layout and its page in parallel, so a layout-only guard doesn't protect the page.
 */
export async function requireCtx(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  return ctx;
}
