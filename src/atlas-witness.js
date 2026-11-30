// Give the tutor an addressable statement and nearby context. The server binds
// each returned ID back to the original line without asking the model to count
// lines or regenerate their punctuation.
export function witnesses(refs, terms) {
  const result = [],
    seen = new Set();
  for (const ref of refs) {
    const lines = ref.text.split("\n");
    const candidates = lines
      .map((text, i) => {
        const line = ref.start + i;
        const lower = text.toLowerCase();
        const hits = terms.filter((t) => lower.includes(t)).length;
        const structural =
          ref.facts?.some((f) => f[0] === line) ||
          /\b(if|return|throw|raise|assert|default|should|must|unless)\b|[=!<>]=/i.test(
            text,
          );
        const score =
          hits * 2 + (structural ? 2 : 0) + (line === ref.focusLine ? 5 : 0);
        return { text, i, line, score };
      })
      .filter(
        (c) =>
          c.text.trim().length >= 4 &&
          /[\p{L}\p{N}]/u.test(c.text) &&
          c.text.length <= 600,
      );
    candidates.sort((a, b) => b.score - a.score || a.i - b.i);
    for (const c of candidates.slice(0, 2)) {
      const key = ref.path + "\n" + c.line;
      if (seen.has(key)) continue;
      seen.add(key);
      const first = Math.max(0, c.i - 2),
        last = Math.min(lines.length, c.i + 3);
      result.push({
        id: result.length + 1,
        path: ref.path,
        line: c.line,
        quote: c.text,
        first: ref.start + first,
        last: ref.start + last - 1,
        excerpt: lines.slice(first, last).join("\n").slice(0, 1150),
      });
    }
  }
  return result;
}
