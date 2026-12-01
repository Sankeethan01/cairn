"use client";

import { useActionState, useRef } from "react";
import { uploadDocumentAction } from "@/app/actions";

export function UploadForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof uploadDocumentAction>>, fd: FormData) => {
    const r = await uploadDocumentAction(prev, fd);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  return (
    <form ref={ref} action={action} className="mt-3 space-y-3">
      <div>
        <label htmlFor="title" className="label">Title</label>
        <input id="title" name="title" className="field" placeholder="Refund policy" />
      </div>
      <div>
        <label htmlFor="file" className="label">File (.txt or .md)</label>
        <input id="file" name="file" type="file" accept=".txt,.md,text/plain,text/markdown" className="field" />
      </div>
      <div>
        <label htmlFor="text" className="label">…or paste text</label>
        <textarea id="text" name="text" rows={4} className="field" />
      </div>
      <p role="status" className={`min-h-5 text-sm font-medium ${state?.error ? "text-red-700" : "text-moss"}`}>{state?.error ?? state?.ok}</p>
      <button className="btn" type="submit" disabled={pending}>{pending ? "Adding…" : "Add document"}</button>
    </form>
  );
}
