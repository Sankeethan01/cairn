"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

type Props = {
  mode: "login" | "signup";
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  githubEnabled: boolean;
  githubAction?: () => Promise<void>;
};

export function AuthForm({ mode, action, githubEnabled, githubAction }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const signup = mode === "signup";
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-3xl font-bold">{signup ? "Create your workspace" : "Sign in"}</h1>
      <form action={formAction} className="card mt-6 space-y-4" noValidate>
        {signup && (
          <>
            <div>
              <label htmlFor="name" className="label">Your name</label>
              <input id="name" name="name" autoComplete="name" required className="field" />
            </div>
            <div>
              <label htmlFor="workspace" className="label">Workspace name</label>
              <input id="workspace" name="workspace" required className="field" />
            </div>
          </>
        )}
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 10 : undefined} aria-describedby={signup ? "pw-hint" : undefined} className="field" />
          {signup && <p id="pw-hint" className="mt-1 text-xs text-ink/70">At least 10 characters.</p>}
        </div>
        <p role="alert" className="min-h-5 text-sm font-medium text-red-700">{state?.error}</p>
        <button type="submit" className="btn w-full" disabled={pending}>{pending ? "Please wait…" : signup ? "Create workspace" : "Sign in"}</button>
      </form>
      {githubEnabled && githubAction && (
        <form action={githubAction} className="mt-3">
          <button type="submit" className="btn-quiet w-full">Continue with GitHub</button>
        </form>
      )}
      <p className="mt-6 text-sm">
        {signup ? "Already have an account? " : "New here? "}
        <Link href={signup ? "/login" : "/signup"} className="font-semibold text-moss underline">{signup ? "Sign in" : "Create a workspace"}</Link>
      </p>
    </main>
  );
}
