import type { Metadata } from "next";
import { getDb } from "@/db/client";
import { AskPanel } from "@/components/AskPanel";
import { UploadForm } from "@/components/UploadForm";
import { listDocuments } from "@/lib/repo";
import { can } from "@/lib/roles";
import { requireCtx } from "@/lib/session";
import { deleteDocumentAction } from "../actions";

export const metadata: Metadata = { title: "Knowledge base" };
export const dynamic = "force-dynamic";

export default async function KnowledgeBase() {
  const ctx = await requireCtx();
  const { db } = await getDb();
  const docs = await listDocuments(db, ctx.tenantId);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">Knowledge base</h1>
        <AskPanel hasDocs={docs.length > 0} />
      </div>
      <aside className="space-y-6" aria-label="Documents">
        <section aria-labelledby="docs-h" className="card">
          <h2 id="docs-h" className="text-xl font-semibold">Documents</h2>
          {docs.length === 0 ? (
            <p className="mt-2 text-sm text-ink/70">Nothing here yet. Add your first document below.</p>
          ) : (
            <ul className="mt-3 divide-y divide-ink/10">
              {docs.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span><b>{d.title}</b><br /><span className="text-ink/70">{d.chunkCount} passages</span></span>
                  {can(ctx.role, "delete_document") && (
                    <form action={deleteDocumentAction}>
                      <input type="hidden" name="id" value={d.id} />
                      <button className="btn-quiet" type="submit" aria-label={`Delete ${d.title}`}>Delete</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        {can(ctx.role, "upload") && (
          <section aria-labelledby="add-h" className="card">
            <h2 id="add-h" className="text-xl font-semibold">Add a document</h2>
            <UploadForm />
          </section>
        )}
      </aside>
    </div>
  );
}
