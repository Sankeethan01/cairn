import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db/client";
import { getEmbedder } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import { respond } from "@/lib/rag";
import { rateLimit } from "@/lib/ratelimit";
import { logQa, searchChunks } from "@/lib/repo";
import { can } from "@/lib/roles";
import { getCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

const body = z.object({ question: z.string().trim().min(3, "Ask a longer question").max(500, "Keep the question under 500 characters") });
const json = (data: unknown, status: number, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

/** Streams newline-delimited JSON: one `sources` event, many `delta` events, then `done`. */
export async function POST(req: Request) {
  const requestId = randomUUID();
  const started = Date.now();
  const ctx = await getCtx();
  if (!ctx) return json({ error: "Sign in required" }, 401);
  if (!can(ctx.role, "ask")) return json({ error: "Forbidden" }, 403);

  const limit = rateLimit(`ask:${ctx.userId}`, 20, 60_000);
  if (!limit.ok) return json({ error: "Too many questions. Try again shortly." }, 429, { "retry-after": String(Math.ceil(limit.retryAfterMs / 1000)) });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]!.message }, 400);
  const { question } = parsed.data;

  const { db } = await getDb();
  const embedder = getEmbedder();
  const [qv] = await embedder.embed([question]);
  const retrieved = await searchChunks(db, ctx.tenantId, embedder, qv!);
  const { sources, mode, stream: answerText } = respond(question, retrieved);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      let answer = "";
      try {
        send({ type: "sources", mode, sources: sources.map(({ n, title, ord, snippet, score }) => ({ n, title, ord, snippet, score })) });
        for await (const text of answerText) {
          answer += text;
          send({ type: "delta", text });
        }
        await logQa(db, { tenantId: ctx.tenantId, userId: ctx.userId, question, answer, sources });
        send({ type: "done" });
      } catch (err) {
        logger.error({ event: "ask_failed", requestId, tenantId: ctx.tenantId, err }, "ask failed");
        send({ type: "error", message: "Something went wrong while answering." });
      } finally {
        // Question text is deliberately not logged (it may contain personal data); only its size.
        logger.info(
          { event: "ask", requestId, tenantId: ctx.tenantId, userId: ctx.userId, questionChars: question.length, sources: sources.length, mode, ms: Date.now() - started },
          "ask completed",
        );
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId } });
}
