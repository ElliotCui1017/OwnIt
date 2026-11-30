// Rank individual lines inside retrieved passages. Multiple parts of a large
// source file may implement different policies under the same symbol.
export function focusPassages(store, id, rev, hits, chosen, terms, base) {
  const candidates = new Map();
  const words = [
    ...new Set(terms.map((s) => s.toLowerCase()).filter((s) => s.length > 1)),
  ];
  const weight = (word) => word === words[0] ? 4 : 1 + Math.min(1, word.length / 12);
  for (const hit of hits) {
    if (/(?:^|\/)(?:.*snapshots?|benchmarks?|fixtures)(?:\/|$)/i.test(hit.path) && !chosen.includes(hit.path)) continue;
    const lines = hit.body.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].trim(),
        lower = text.toLowerCase();
      if (text.length < 4 || text.length > 520) continue;
      const matches = words.filter((t) => lower.includes(t));
      if (!matches.length) continue;
      const neighborhood = lines.slice(Math.max(0, i - 3), i + 4).join(" ").toLowerCase();
      const line = Number(hit.start) + i,
        key = hit.path + "\n" + line;
      const behavior =
          /\b(if|unless|return|raise|throw|assert|continue|break|while|default|only|must|should|when)\b|[=!<>]=|=>/i.test(
            hit.role === "document" ? neighborhood : text,
        );
      const score =
        matches.reduce((v, t) => v + weight(t), 0) +
        (behavior ? 1.6 : 0) +
        (chosen.includes(hit.path) ? 0.6 : 0) +
        (hit.role === "document" ? words.filter((t) => neighborhood.includes(t)).reduce((v, t) => v + weight(t) * 0.35, 0) : 0) +
        (hit.role === "test" ? 0.35 : 0) -
        (/\.d\.[cm]?ts$/.test(hit.path) ? 1.3 : 0) -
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
  for (const role of ["source", "test", "document"])
    take(sorted.find((s) => s.role === role));
  const core = selected.find((s) => s.role === "source");
  if (core) take(sorted.find((s) => s.path === core.path && Math.abs(s.line - core.line) >= 13));
  const leadDoc = words[0] && store.find(id, rev, [words[0]])
    .filter((hit) => hit.role === "document" && !/(?:^|\/)(?:changelog|history|license)/i.test(hit.path) &&
      /\b(?:only|unless|by default|at least|if)\b/i.test(hit.body))
    .find((hit) => sorted.some((s) => s.path === hit.path && s.line >= hit.start && s.line <= hit.end));
  if (leadDoc) take(sorted.find((s) => s.path === leadDoc.path && s.line >= leadDoc.start && s.line <= leadDoc.end));
  for (const path of chosen) take(sorted.find((s) => s.path === path));
  for (const hit of sorted) {
    if (selected.length >= 13) break;
    take(hit);
  }
  const focused = base.filter((ref) => ref.reason === "discussion").slice(0, 2);
  for (const hit of selected) {
    if (focused.some((ref) => ref.path === hit.path && ref.start <= hit.line && ref.end >= hit.line)) continue;
    const r = store.passage(id, rev, hit.path, Math.max(1, hit.line - 5), 24);
    focused.push({ ...r, focusLine: hit.line, reason: "matched context" });
  }
  for (const ref of base) {
    if (focused.length >= 15) break;
    if (!focused.some((r) => r.path === ref.path)) focused.push(ref);
  }
  return focused.length ? focused : base;
}

// Match the project's documented vocabulary against implementation as well as
// against identifiers proposed by the locator. Short utility names are weak
// evidence when their file contains none of the terms used to describe the rule.
export function expandWithDocs(store, id, rev, terms, excluded) {
  const top = terms.slice(0, 3).flatMap((term, index) => store.find(id, rev, [term])
    .filter((hit) => hit.role === "document" && !excluded.has(hit.path) &&
      !/(?:^|\/)(?:changelog|history|license)(?:\.|$)/i.test(hit.path))
    .slice(0, index === 0 ? 6 : 1));
  const identifiers = new Set();
  for (const hit of top) {
    const text = store.passage(id, rev, hit.path, Math.max(1, hit.start - 5), 26)?.text || hit.body;
    for (const match of text.matchAll(/\b[a-z]+[A-Z][a-zA-Z0-9]+\b/g)) {
      const term = match[0].toLowerCase();
      if (!terms.includes(term)) identifiers.add(term);
    }
  }
  const extra = [...identifiers].slice(0, 4);
  const ranked = store.find(id, rev, [...terms, ...extra]);
  const distinct = new Map();
  const independent = [...terms.slice(0, 2), ...extra].flatMap((term) => store.find(id, rev, [term]));
  const sourceFiles = [...new Set(independent.filter((hit) => hit.role === "source" && !excluded.has(hit.path) &&
    !/(?:^|\/)(?:.*snapshots?|benchmarks?|fixtures)(?:\/|$)/i.test(hit.path)).map((hit) => hit.path))].slice(0, 20);
  const filePassages = sourceFiles.flatMap((path) => store.find(id, rev, terms.slice(0, 3), path).slice(0, 7));
  for (const hit of [...ranked, ...top, ...independent, ...filePassages]) {
    if (!excluded.has(hit.path)) distinct.set(hit.path + "\n" + hit.start, hit);
  }
  return { terms: [...terms, ...extra], ranked: [...distinct.values()] };
}
