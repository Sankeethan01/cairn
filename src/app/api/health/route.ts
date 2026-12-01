import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { getEmbedder } from "@/lib/embeddings";
import { answerMode } from "@/lib/rag";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { db, kind } = await getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ status: "ok", db: kind, embedder: getEmbedder().id, answerer: answerMode(), uptimeSec: Math.round(process.uptime()) });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
