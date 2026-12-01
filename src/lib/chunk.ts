const MAX_CHARS = 800;

/** Split on sentence ends while keeping the punctuation attached. */
function sentences(text: string): string[] {
  return text.match(/[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

/**
 * Paragraph-aware chunker. Paragraphs are packed up to ~800 characters; an oversized paragraph is
 * split by sentence. The last sentence of a chunk is repeated at the start of the next one so an
 * answer that straddles a boundary is still retrievable.
 */
export function chunkText(input: string, maxChars = MAX_CHARS): string[] {
  const text = input.replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  const units = text
    .split(/\n{2,}/)
    .flatMap((p) => (p.length <= maxChars ? [p.trim()] : sentences(p)))
    .filter(Boolean);

  const out: string[] = [];
  let current = "";
  let lastUnit = "";
  for (const unit of units) {
    if (current && current.length + unit.length + 1 > maxChars) {
      out.push(current);
      current = lastUnit.length < maxChars / 2 ? lastUnit : "";
    }
    current = current ? `${current}\n${unit}` : unit;
    lastUnit = unit;
  }
  if (current) out.push(current);
  // A single unit longer than maxChars (e.g. no punctuation) is hard-cut.
  return out.flatMap((c) => (c.length > maxChars * 1.5 ? c.match(new RegExp(`.{1,${maxChars}}`, "gs")) ?? [c] : [c]));
}
