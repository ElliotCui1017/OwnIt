// Rank individual lines inside retrieved passages. Multiple parts of a large
// source file may implement different policies under the same symbol.
export function focusPassages(store, id, rev, hits, chosen, terms, base) {
  const candidates = new Map();
  const words = [
    ...new Set(terms.map((s) => s.toLowerCase()).filter((s) => s.length > 1)),
  ];
  for (const hit of hits) {
    const lines = hit.body.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].trim(),
        lower = text.toLowerCase();
      if (text.length < 4 || text.length > 520) continue;
      const matches = words.filter((t) => lower.includes(t));
      if (!matches.length) continue;
      const line = Number(hit.start) + i,
        key = hit.path + "\n" + line;
      const behavior =
        /\b(if|unless|return|raise|throw|assert|continue|break|while|default|only|must|should|when)\b|[=!<>]=|=>/i.test(
          text,
        );
      const score =
        matches.reduce((v, t) => v + 1 + Math.min(1, t.length / 12), 0) +
        (behavior ? 1.6 : 0) +
        (chosen.includes(hit.path) ? 1.25 : 0) +
        (hit.role === "test" ? 0.35 : 0) -
        (/(?:^|\/)(?:changelog|history|license)/i.test(hit.path) ? 2 : 0) -
        (text.startsWith("import ") || text.startsWith("from ") ? 1 : 0);
      if (!candidates.has(key) || candidates.get(key).score < score)
        candidates.set(key, { path: hit.path, line, score, role: hit.role });
    }
  }
  const sorted = [...candidates.values()].sort(
    (a, b) => b.score - a.score || a.line - b.line,
  );
  const selected = [];
  function take(hit) {
    if (
      !hit ||
      selected.some(
        (s) => s.path === hit.path && Math.abs(s.line - hit.line) < 8,
      ) ||
      selected.filter((s) => s.path === hit.path).length >= 4
    )
      return;
    selected.push(hit);
  }
  for (const path of chosen) take(sorted.find((s) => s.path === path));
  for (const role of ["source", "test", "document"])
    take(sorted.find((s) => s.role === role));
  for (const hit of sorted) {
    if (selected.length >= 13) break;
    take(hit);
  }
  const focused = selected.map((hit) => {
    const r = store.passage(id, rev, hit.path, Math.max(1, hit.line - 3), 9);
    return { ...r, focusLine: hit.line, reason: "matched context" };
  });
  for (const ref of base) {
    if (focused.length >= 15) break;
    if (!focused.some((r) => r.path === ref.path)) focused.push(ref);
  }
  return focused.length ? focused : base;
}
