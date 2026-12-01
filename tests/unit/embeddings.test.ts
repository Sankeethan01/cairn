import { describe, expect, it } from "vitest";
import { hashEmbed, tokenize } from "@/lib/embeddings";

const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

describe("hashEmbed", () => {
  it("is deterministic, 256-dimensional and unit length", () => {
    const a = hashEmbed("How do I reset my password?");
    expect(a).toHaveLength(256);
    expect(hashEmbed("How do I reset my password?")).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1, 6);
  });

  it("ranks a related passage above an unrelated one", () => {
    const q = hashEmbed("how long do refunds take");
    const related = hashEmbed("Refunds are processed within 5 business days of approval.");
    const unrelated = hashEmbed("The office kitchen is cleaned every Friday afternoon.");
    expect(cosine(q, related)).toBeGreaterThan(cosine(q, unrelated) + 0.1);
  });

  it("tokenizer drops stopwords and simple plurals", () => {
    expect(tokenize("The refunds are processed")).toEqual(["refund", "processed"]);
  });

  it("handles empty text without NaN", () => {
    expect(hashEmbed("").every((x) => Number.isFinite(x))).toBe(true);
  });
});
