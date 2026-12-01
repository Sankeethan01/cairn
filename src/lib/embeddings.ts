import { embedMany } from "ai";
import { openai } from "@ai-sdk/openai";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";

export interface Embedder {
  /** Stored with each chunk; retrieval only compares vectors made by the same embedder. */
  id: string;
  /** Minimum cosine similarity for a chunk to count as relevant. */
  minScore: number;
  embed(texts: string[]): Promise<number[][]>;
}

const STOPWORDS = new Set(
  "a an the and or but if of to in on at by for with from as is are was were be been it its this that these those i you he she we they what which who how when where why do does did can could should would not no yes".split(" "),
);

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t));
}

const HASHES = 3;

/**
 * Feature hashing of unigrams and bigrams into a fixed-size, L2-normalised vector. Each feature is
 * written to three buckets with random signs, so one unlucky collision can't cancel it out.
 * Deterministic and offline: it matches shared words, not meaning, which is why it's only the demo fallback.
 */
export function hashEmbed(text: string, dims = EMBEDDING_DIMENSIONS): number[] {
  const v = new Array<number>(dims).fill(0);
  const toks = tokenize(text);
  const counts = new Map<string, number>();
  for (let i = 0; i < toks.length; i++) {
    counts.set(toks[i]!, (counts.get(toks[i]!) ?? 0) + 1);
    if (i > 0) counts.set(`${toks[i - 1]}_${toks[i]}`, (counts.get(`${toks[i - 1]}_${toks[i]}`) ?? 0) + 0.5);
  }
  for (const [feat, c] of counts) {
    const w = (1 + Math.log(c)) / Math.sqrt(HASHES);
    for (let k = 0; k < HASHES; k++) {
      const h = fnv1a(`${k}:${feat}`);
      v[h % dims]! += (h & 0x100 ? 1 : -1) * w;
    }
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export const localEmbedder: Embedder = {
  id: "local-hash-v1",
  // Zero on purpose: with so few features, noise and signal overlap, so relevance is decided by the
  // offline answerer's word-overlap check instead.
  minScore: 0,
  embed: async (texts) => texts.map((t) => hashEmbed(t)),
};

export const openaiEmbedder: Embedder = {
  id: "openai-text-embedding-3-small-256",
  minScore: 0.2,
  async embed(texts) {
    const { embeddings } = await embedMany({
      model: openai.embedding("text-embedding-3-small"),
      values: texts,
      providerOptions: { openai: { dimensions: EMBEDDING_DIMENSIONS } },
    });
    return embeddings;
  },
};

export function getEmbedder(): Embedder {
  return process.env.OPENAI_API_KEY ? openaiEmbedder : localEmbedder;
}
