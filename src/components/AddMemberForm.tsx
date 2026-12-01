"use client";

import { useActionState } from "react";
import { addMemberAction } from "@/app/actions";

export function AddMemberForm({ canGrantOwner }: { canGrantOwner: boolean }) {
  const [state, action, pending] = useActionState(addMemberAction, undefined);
  return (
    <form action={action} className="mt-3 grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
      <div>
        <label htmlFor="m-email" className="label">Email of an existing account</label>
        <input id="m-email" name="email" type="email" required className="field" />
      </div>
      <div>
        <label htmlFor="m-role" className="label">Role</label>
        <select id="m-role" name="role" defaultValue="member" className="field">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
          {canGrantOwner && <option value="owner">Owner</option>}
        </select>
      </div>
      <button className="btn" type="submit" disabled={pending}>Add</button>
      <p role="status" className={`text-sm font-medium sm:col-span-3 ${state?.error ? "text-red-700" : "text-moss"}`}>{state?.error ?? state?.ok}</p>
    </form>
  );
}
