import { describe, expect, it } from "vitest";
import { chunkText } from "@/lib/chunk";

describe("chunkText", () => {
  it("returns nothing for blank input", () => {
    expect(chunkText("   \n\n ")).toEqual([]);
  });

  it("keeps a short document as one chunk", () => {
    expect(chunkText("Refunds take 5 days.\n\nContact support.")).toEqual(["Refunds take 5 days.\nContact support."]);
  });

  it("never exceeds the size limit by much and loses no sentence", () => {
    const sentences = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} explains topic ${i}.`);
    const out = chunkText(sentences.join(" "), 300);
    expect(out.length).toBeGreaterThan(3);
    for (const c of out) expect(c.length).toBeLessThanOrEqual(450);
    const joined = out.join(" ");
    for (const s of sentences) expect(joined).toContain(s);
  });

  it("repeats the last unit of a chunk at the start of the next (overlap)", () => {
    const paras = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ${"word ".repeat(30)}`.trim());
    const out = chunkText(paras.join("\n\n"), 400);
    expect(out.length).toBeGreaterThan(2);
    const lastOfFirst = out[0]!.split("\n").at(-1)!;
    expect(out[1]!.startsWith(lastOfFirst)).toBe(true);
  });

  it("hard-cuts text with no punctuation", () => {
    const out = chunkText("x".repeat(5000), 800);
    expect(out.length).toBeGreaterThan(4);
    expect(out.every((c) => c.length <= 1200)).toBe(true);
  });
});
