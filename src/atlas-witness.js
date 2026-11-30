// Each ID refers to an intact range that the learner can inspect directly.
export function witnesses(refs, terms) {
  const excerpts = [];
  let size = 0;
  function add(ref, lines, from, to) {
    const first = ref.start + from;
    const last = ref.start + to - 1;
    const excerpt = lines.slice(from, to).join("\n");
    if (!excerpt.trim() || size + excerpt.length > 10500 ||
        excerpts.some((e) => e.path === ref.path && first >= e.first && last <= e.last)) return;
    excerpts.push({ id: excerpts.length + 1, path: ref.path, first, last, excerpt });
    size += excerpt.length;
  }
  for (const ref of refs) {
    if (ref.partial) continue;
    const lines = ref.text.split("\n");
    if (ref.reason === "discussion" && lines.length > 24) {
      add(ref, lines, 0, 23);
      add(ref, lines, 18, lines.length);
      continue;
    }
    const candidates = lines
      .map((text, i) => {
        const line = ref.start + i;
        const lower = text.toLowerCase();
        const hits = terms.filter((t) => lower.includes(t)).length;
        const structural =
          ref.facts?.some((f) => f[0] === line) ||
          /\b(if|return|throw|raise|assert|default|should|must|unless|await|catch|finally|reject)\b|[=!<>]=/i.test(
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
    if (!candidates.length) continue;
    const primary = candidates[0];
    let first = Math.max(0, primary.i - 5);
    let last = Math.min(lines.length, primary.i + 18);
    while (lines.slice(first, last).join("\n").length > 1600) {
      if (last > primary.i + 1) last--;
      else first++;
    }
    add(ref, lines, first, last);
  }
  return excerpts;
}
