import { describe, expect, it } from "vitest";
import { NO_ANSWER, buildPrompt, extractiveAnswer, respond, type Source } from "@/lib/rag";

const src = (n: number, title: string, snippet: string): Source => ({ n, documentId: `d${n}`, title, ord: 0, snippet, score: 0.5 });

describe("offline answerer", () => {
  const sources = [
    src(1, "Refund policy", "Refunds are processed within 5 business days. Shipping costs are not refundable."),
    src(2, "Onboarding", "New hires get a laptop on day one. The kitchen is cleaned on Fridays."),
  ];

  it("cites the passage the sentence came from", () => {
    const r = extractiveAnswer("how long do refunds take", sources);
    expect(r.text).toContain("5 business days. [1]");
    expect(r.sources.map((x) => x.title)).toEqual(["Refund policy"]);
  });

  it("returns only the passages it quotes, renumbered to match the markers", () => {
    const r = extractiveAnswer("when do new hires get a laptop", sources);
    expect(r.sources).toHaveLength(1);
    expect(r.sources[0]).toMatchObject({ n: 1, title: "Onboarding" });
    expect(r.text).toMatch(/\[1\]$/);
  });

  it("says so, with no sources, when nothing overlaps", () => {
    expect(extractiveAnswer("quarterly revenue forecast", sources)).toEqual({ text: NO_ANSWER, sources: [] });
  });

  it("streams the same text it would return", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const r = respond("how long do refunds take", sources);
    let out = "";
    for await (const d of r.stream) out += d;
    expect(r.mode).toBe("offline");
    expect(out).toBe(extractiveAnswer("how long do refunds take", sources).text);
  });

  it("answers with NO_ANSWER when there is nothing retrieved", async () => {
    let out = "";
    for await (const d of respond("anything", []).stream) out += d;
    expect(out).toBe(NO_ANSWER);
  });

  it("marks retrieved text as untrusted in the prompt", () => {
    expect(buildPrompt("q", sources)).toContain("[1] (Refund policy)");
  });
});
