import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";

export default async function Home() {
  if ((await auth())?.user) redirect("/app");
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-widest text-moss">Cairn</p>
      <h1 className="mt-3 text-4xl font-bold leading-tight sm:text-5xl">Ask your team&apos;s documents, with sources.</h1>
      <p className="mt-5 max-w-xl text-lg text-ink/80">
        Each workspace keeps its own documents, enforced by the database itself. Upload notes and policies, ask a question, and get an answer
        that points back to the passages it came from.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/signup" className="btn">Create a workspace</Link>
        <Link href="/login" className="btn-quiet">Sign in</Link>
      </div>
      <ul className="mt-12 grid gap-4 text-sm sm:grid-cols-3">
        <li className="card"><b>Isolated by default.</b> Postgres row-level security keeps one team&apos;s rows invisible to another, even for a buggy query.</li>
        <li className="card"><b>Cited answers.</b> Every answer lists the passages it used so you can check it.</li>
        <li className="card"><b>Roles.</b> Owners, admins and members, checked on the server on every request.</li>
      </ul>
    </main>
  );
}
