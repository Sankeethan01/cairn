import Link from "next/link";
import { getDb } from "@/db/client";
import { listMemberships } from "@/lib/repo";
import { requireCtx } from "@/lib/session";
import { logoutAction, switchWorkspaceAction } from "../actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCtx();
  const { db } = await getDb();
  const workspaces = await listMemberships(db, ctx.userId);
  return (
    <>
      <header className="border-b border-ink/15 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
          <Link href="/app" className="text-lg font-bold">Cairn</Link>
          {workspaces.length > 1 ? (
            <form action={switchWorkspaceAction} className="flex items-center gap-2 text-sm">
              <label htmlFor="ws" className="text-ink/70">Workspace</label>
              <select id="ws" name="tenantId" defaultValue={ctx.tenantId} className="rounded-lg border border-ink/30 bg-white px-2 py-1">
                {workspaces.map((w) => <option key={w.tenantId} value={w.tenantId}>{w.tenantName} ({w.role})</option>)}
              </select>
              <button className="btn-quiet" type="submit">Switch</button>
            </form>
          ) : (
            <span className="text-sm text-ink/70">{ctx.tenantName}</span>
          )}
          <nav aria-label="Main" className="flex gap-4 text-sm font-medium">
            <Link href="/app" className="hover:underline">Knowledge base</Link>
            <Link href="/app/team" className="hover:underline">Team</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-ink/70">{ctx.email} · {ctx.role}</span>
            <form action={logoutAction}><button className="btn-quiet" type="submit">Sign out</button></form>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </>
  );
}
