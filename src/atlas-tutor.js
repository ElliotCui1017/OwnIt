import { array, obj, str, matchesContract } from "./contracts.js";
import { AppError } from "./agentaus.js";
import { focusPassages } from "./atlas-focus.js";
import { witnesses } from "./atlas-witness.js";

const stop = new Set(
  "a an and are as at be by can could do does for from how i if in into is it its me my of on or our that the their them there these they this to we what when where which who why with would you your".split(
    " ",
  ),
);
const integer = { type: "integer" };
const mapSchema = obj({
  terms: { ...array(str), maxItems: 8 },
  paths: { ...array(str), maxItems: 3 },
});
const answerSchema = obj({
  status: { type: "string", enum: ["answer", "missing"] },
  steps: {
    ...array(obj({ source: integer, explanation: str })),
    maxItems: 4,
  },
  gap: str,
  next: str,
});

function termsOf(text) {
  return [
    ...new Set(
      (
        text
          .replace(/([a-z])([A-Z])/g, "$1 $2")
          .toLowerCase()
          .match(/[a-z0-9_][a-z0-9_-]{1,48}|\p{Script=Han}{2,10}/gu) || []
      ).filter((w) => !stop.has(w)),
    ),
  ].slice(0, 28);
}

function catalogFor(store, id, rev, ranked, excluded) {
  const files = store.catalog(id, rev).filter((f) => !excluded.has(f.path));
  const hits = new Set(ranked.slice(0, 12).map((r) => r.path));
  const weight = (f) =>
    hits.has(f.path)
      ? 0
      : f.role === "manifest"
        ? 1
        : f.role === "source"
          ? 2
          : f.role === "document"
            ? 3
            : 4;
  files.sort((a, b) => weight(a) - weight(b));
  const catalog = [];
  let size = 0;
  for (const f of files) {
    const item = {
      path: f.path,
      definitions: [
        ...new Set(
          JSON.parse(f.symbols)
            .sort((a, b) => b[2] - b[1] - (a[2] - a[1]))
            .map((s) => s[0]),
        ),
      ].slice(0, 12),
    };
    size += JSON.stringify(item).length;
    if (size > 15000) break;
    catalog.push(item);
  }
  return { catalog, omitted: files.length - catalog.length };
}

function select(store, id, rev, ranked, chosen, last, follow, terms) {
  const refs = [],
    edges = [],
    used = new Set();
  function add(path, line = 1, reason = "passage", length = 32) {
    if (!path || used.has(path) || refs.length >= 7) return;
    const ref = store.passage(id, rev, path, Number(line), length);
    if (ref) {
      refs.push({ ...ref, reason });
      used.add(path);
    }
  }
  for (const path of chosen.slice(0, 3))
    add(path, store.find(id, rev, terms, path)[0]?.start || 1, "routed");
  if (follow)
    for (const r of (last?.refs || []).slice(0, 2))
      add(r.path, r.start, "discussion");
  let additional = 0;
  for (const r of ranked) {
    if (used.has(r.path)) continue;
    add(r.path, r.start, "passage");
    if (++additional >= (chosen.length ? 2 : 3)) break;
  }
  if (!refs.length)
    for (const r of store.overview(id, rev).cards.slice(0, 3))
      add(r.path, r.start, "orientation");
  for (const ref of refs.slice(0, 3)) {
    const neighbors = store.links(id, rev, ref.path);
    const outgoing = neighbors.filter((e) => e.src === ref.path);
    const incoming = neighbors.filter((e) => e.dst === ref.path);
    const order = [
      ...outgoing.filter((e) => e.line >= ref.start && e.line <= ref.end),
      ...incoming.filter((e) =>
        /(^|\/)(test|spec)|[.-](test|spec)\./i.test(e.src),
      ),
      ...outgoing,
      ...incoming,
    ];
    for (const e of order.slice(0, 14)) {
      const path = e.src === ref.path ? e.dst : e.src;
      add(
        path,
        path === e.src
          ? Math.max(1, e.line - 2)
          : ranked.find((r) => r.path === path)?.start || 1,
        path === e.dst ? "dependency" : "consumer",
      );
      if (
        used.has(path) &&
        !edges.some((x) => x.src === e.src && x.dst === e.dst)
      )
        edges.push(e);
      if (edges.length >= 8) break;
    }
    if (edges.length >= 8) break;
  }
  for (const r of ranked) {
    if (refs.length >= 7) break;
    add(r.path, r.start, "passage");
  }
  // A long function can span more than one search passage. Keep the next
  // independently matching region even when it is in an already selected file.
  for (const path of chosen.slice(0, 2)) {
    const extra = store
      .find(id, rev, terms, path)
      .find(
        (hit) =>
          !refs.some(
            (r) => r.path === path && hit.start <= r.end && hit.end >= r.start,
          ),
      );
    if (extra) {
      const ref = store.passage(id, rev, path, Number(extra.start), 32);
      if (ref) refs.push({ ...ref, reason: "related passage" });
    }
  }
  return { refs, edges };
}

export async function tutorTurn(
  store,
  id,
  rev,
  input,
  ask,
  language,
  observe = () => {},
  onReading = () => {},
) {
  const question = String(input.question || "").trim();
  if (!question || question.length > 1600)
    throw new AppError(400, "Enter a question of 1–1600 characters.");
  const mode = input.mode || "local",
    level = input.level || "beginner";
  if (
    !["local", "explain", "discover"].includes(mode) ||
    !["beginner", "maintainer"].includes(level)
  )
    throw new AppError(400, "Unknown tutor option.");
  const past = store.thread(id, 4).filter((t) => t.rev === rev);
  const last = past.at(-1);
  const follow = Boolean(
    last &&
      (input.follow === true ||
        /^(then|and |so |what about|why is that|what if|can you explain that|再|那|接着|继续|如果呢|为什么呢)/i.test(
          question,
        )),
  );
  const excluded = new Set(Array.isArray(input.omit) ? input.omit : []);
  const discussion =
    input.history === false || !follow
      ? []
      : past
          .slice(-2)
          .filter((t) => t.refs.every((r) => !excluded.has(r.path)))
          .map((t) => ({
            question: t.question,
            points:
              t.steps
                ?.map((s) => s.explanation)
                .join(" ")
                .slice(0, 600) || "",
            sources: t.refs.slice(0, 3).map((r) => r.path),
          }));
  let terms = termsOf(question),
    ranked = store.find(id, rev, terms),
    chosen = [];
  if (mode === "discover") {
    const catalog = catalogFor(store, id, rev, ranked, excluded);
    const routing = await ask(
      "First translate the user-visible symptom into the concrete technical mechanism in the source language. Search for the governing policy, not adjacent utilities. Route a learner's question to the implementation and an independent test or documentation source. Translate their intent to project terminology. Choose up to three exact paths from catalog and up to eight search terms (use short English identifiers or words in the source language). Prefer the governing behavior over filenames that only restate the question.",
      { ...catalog, discussion, question },
      mapSchema,
      observe,
      language,
    );
    if (!matchesContract(routing, mapSchema))
      throw new AppError(
        502,
        "The model returned an unreadable source selection.",
      );
    const allowed = new Set(catalog.catalog.map((f) => f.path));
    chosen = routing.paths.filter((p) => allowed.has(p)).slice(0, 3);
    const proposed = routing.terms.slice(0, 8);
    const technical = [
      ...new Set([
        ...proposed.flatMap(
          (t) => t.toLowerCase().match(/[\p{L}\p{N}_-]{2,50}/gu) || [],
        ),
        ...termsOf(proposed.join(" ")),
      ]),
    ];
    terms = technical.length ? technical : terms;
    ranked = store.find(id, rev, terms);
  }
  if (follow && !ranked.length && last)
    ranked = store.find(id, rev, termsOf(last.question));
  const sameReading = mode === "explain" && last?.question === question;
  const selected = sameReading
    ? last
    : select(store, id, rev, ranked, chosen, last, follow, terms);
  const edges = selected.edges;
  const refs =
    mode === "discover"
      ? focusPassages(store, id, rev, ranked, chosen, terms, selected.refs)
      : selected.refs;
  const common = {
    question,
    level,
    mode,
    language,
    refs,
    edges,
    follow,
    at: new Date().toISOString(),
    basis: chosen.length
      ? "model-selection"
      : ranked.length
        ? "passages"
        : follow
          ? "discussion"
          : "orientation",
  };
  if (mode === "local") return common;
  onReading({ ...common, mode: "local" });
  const sources = witnesses(
    refs.filter((r) => !excluded.has(r.path)),
    terms,
  );
  if (!sources.length)
    throw new AppError(400, "Keep at least one source in this request.");
  const shared = new Set(sources.map((s) => s.path));
  const data = {
    level,
    version: rev,
    earlierDiscussion: discussion,
    sources,
    imports: edges.filter((e) => shared.has(e.src) && shared.has(e.dst)),
    question,
  };
  const answer = await ask(
    "Answer the final question as the learner's project tutor. The source list contains numbered, exact statements with nearby context. Pick only statements that actually answer this question. Use their id in source. Lead with the direct answer and show how an actual input moves through the relevant condition to its result. A beginner needs unfamiliar terms explained; a maintainer needs the relevant dependency and a check. Use at most three brief steps. For a follow-up, answer the new part directly. If you cannot establish the deciding rule, set status to missing, steps to [] and name the missing fact in gap. For status answer, leave gap empty. Never claim an unexecuted test ran or that the learner has mastered the project. End with one optional next question.",
    data,
    answerSchema,
    observe,
    language,
  );
  if (
    !matchesContract(answer, answerSchema) ||
    answer.steps.length > 6 ||
    (!answer.steps.length && !answer.gap.trim())
  )
    throw new AppError(
      502,
      "No grounded answer was returned. The local reading is still available.",
    );
  const hasGap = answer.status === "missing";
  const steps = (hasGap ? [] : answer.steps).flatMap((s) => {
    const ref = sources.find((r) => r.id === s.source);
    if (!ref || !s.explanation.trim()) return [];
    return {
      explanation: s.explanation.slice(0, 2600),
      path: ref.path,
      line: ref.line,
      quote: ref.quote,
    };
  });
  if (!hasGap && !steps.length)
    throw new AppError(
      502,
      "The tutor could not tie its explanation to a unique original line. The local reading is saved.",
    );
  return {
    ...common,
    refs: refs.filter((r) => shared.has(r.path)),
    steps,
    withheld: hasGap ? 0 : answer.steps.length - steps.length,
    gap: hasGap ? answer.gap.slice(0, 1200) : "",
    next: answer.next.slice(0, 700),
  };
}
