import type { Metadata } from "next";
import { getDb } from "@/db/client";
import { AddMemberForm } from "@/components/AddMemberForm";
import { listMembers } from "@/lib/repo";
import { can } from "@/lib/roles";
import { requireCtx } from "@/lib/session";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function Team() {
  const ctx = await requireCtx();
  const { db } = await getDb();
  const members = await listMembers(db, ctx.tenantId);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Team</h1>
      <section aria-labelledby="members-h" className="card">
        <h2 id="members-h" className="text-xl font-semibold">Members of {ctx.tenantName}</h2>
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr className="border-b border-ink/15"><th scope="col" className="py-2">Name</th><th scope="col">Email</th><th scope="col">Role</th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId} className="border-b border-ink/10"><td className="py-2">{m.name ?? "-"}</td><td>{m.email}</td><td className="capitalize">{m.role}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      {can(ctx.role, "manage_members") ? (
        <section aria-labelledby="invite-h" className="card">
          <h2 id="invite-h" className="text-xl font-semibold">Add a member</h2>
          <AddMemberForm canGrantOwner={can(ctx.role, "grant_owner")} />
        </section>
      ) : (
        <p className="text-sm text-ink/70">Only owners and admins can add members.</p>
      )}
    </div>
  );
}
