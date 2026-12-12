type Token = { text: string; start: number; end: number };

function tokens(text: string): Token[] {
  return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({
    text: m[0].toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/**
 * Finds the span of `source` that `quote` refers to, ignoring case, punctuation and spacing.
 * Returns the source's own characters, so a citation is always verbatim, or null if the
 * quote was not actually said.
 */
export function locateQuote(source: string, quote: string): { start: number; end: number; text: string } | null {
  const haystack = tokens(source);
  const needle = tokens(quote);
  if (needle.length === 0) return null;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((token, j) => token.text === haystack[i + j].text)) {
      const start = haystack[i].start;
      const end = haystack[i + needle.length - 1].end;
      return { start, end, text: source.slice(start, end) };
    }
  }
  return null;
}
