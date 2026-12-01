"use client";

import { useRef, useState } from "react";

type Src = { n: number; title: string; ord: number; snippet: string; score: number };
type Mode = "anthropic" | "openai" | "offline";

export function AskPanel({ hasDocs }: { hasDocs: boolean }) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Src[]>([]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    abort.current?.abort();
    abort.current = new AbortController();
    setBusy(true); setError(""); setAnswer(""); setSources([]);
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q }), signal: abort.current.signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Request failed");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "sources") { setSources(ev.sources); setMode(ev.mode); }
          else if (ev.type === "delta") setAnswer((a) => a + ev.text);
          else if (ev.type === "error") setError(ev.message);
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="ask-h" className="card">
      <h2 id="ask-h" className="text-xl font-semibold">Ask a question</h2>
      <form onSubmit={ask} className="mt-3 flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label htmlFor="q" className="sr-only">Your question</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} minLength={3} maxLength={500} required className="field mt-0" placeholder={hasDocs ? "e.g. How long do refunds take?" : "Add a document first"} />
        </div>
        <button className="btn" type="submit" disabled={busy || q.trim().length < 3}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      {mode === "offline" && (
        <p className="mt-3 rounded-lg bg-clay/10 px-3 py-2 text-sm text-ink">
          <b>Offline demo mode.</b> No AI key is set, so answers are sentences picked from your documents, not written by a language model. Set <code>ANTHROPIC_API_KEY</code> or <code>OPENAI_API_KEY</code> for generated answers.
        </p>
      )}
      <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p>
      <div aria-live="polite" className="mt-4 min-h-6 whitespace-pre-wrap text-base" data-testid="answer">{answer}</div>
      {sources.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink/70">Sources</h3>
          <ol className="mt-2 space-y-2">
            {sources.map((s) => (
              <li key={s.n} className="rounded-lg border border-ink/15 p-3 text-sm">
                <p className="font-semibold">[{s.n}] {s.title} <span className="font-normal text-ink/70">· passage {s.ord + 1} · match {(s.score * 100).toFixed(0)}%</span></p>
                <p className="mt-1 text-ink/80">{s.snippet.length > 280 ? s.snippet.slice(0, 280) + "…" : s.snippet}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
