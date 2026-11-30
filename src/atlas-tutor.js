import { array, obj, str, matchesContract } from "./contracts.js";
import { AppError } from "./agentaus.js";
import { expandWithDocs, focusPassages } from "./atlas-focus.js";
import { witnesses } from "./atlas-witness.js";

const stop = new Set(
  "a an and are as at be by can could do does for from how i if in into is it its me my of on or our that the their them there these they this to we what when where which who why with would you your".split(
    " ",
  ),
);
const integer = { type: "integer" };
const mapSchema = obj({
  terms: { ...array(str), maxItems: 6 },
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
      : f.role === "document"
        ? 1
        : f.role === "source"
          ? 2
          : f.role === "test"
            ? 3
            : 4;
  files.sort((a, b) => weight(a) - weight(b));
  const catalog = [];
  let size = 0;
  for (const f of files) {
    const definitions = [...new Set(JSON.parse(f.symbols)
      .sort((a, b) => b[2] - b[1] - (a[2] - a[1]))
      .map((s) => s[0]))].slice(0, 5);
    const item = { path: f.path };
    if (definitions.length) item.definitions = definitions;
    size += JSON.stringify(item).length;
    if (size > 9500) break;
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
  if (follow) {
    for (const step of (last?.steps || []).slice(0, 3))
      add(step.path, Math.max(1, step.line - 5), "discussion", 40);
    for (const r of (last?.refs || []).slice(0, 2))
      add(r.path, r.start, "discussion");
  }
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
    !["local", "auto", "explain", "discover"].includes(mode) ||
    !["beginner", "maintainer"].includes(level)
  )
    throw new AppError(400, "Unknown tutor option.");
  const past = store.versionTurns(id, rev, Number.MAX_SAFE_INTEGER, 6);
  const last = past.at(-1);
  const lastAnswer = past.findLast((t) => t.steps?.length) || last;
  const follow = Boolean(
    lastAnswer && input.history !== false &&
      (input.follow === true ||
        /^(then\b|and |so |what about|why is that|what if|can you explain that)/i.test(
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
            sources: [...new Set((t.steps || []).map((s) => s.path))],
          }));
  const reuse = follow && lastAnswer?.steps?.length;
  const discover = mode === "discover" || (mode === "auto" && !reuse);
  let terms = reuse
      ? [...new Set([...(lastAnswer.searchTerms || termsOf(lastAnswer.question)).slice(0, 10), ...termsOf(question)])]
      : termsOf(question),
    ranked = store.find(id, rev, terms),
    chosen = [];
  if (discover) {
    const catalog = catalogFor(store, id, rev, ranked, excluded);
    const routing = await ask(
      "Translate what the learner observes into terminology a maintainer would use. Put the best technical term first. Add likely feature flags, conditions or checking functions that determine the outcome, including exact identifiers when known. Do not simply repeat the learner's vocabulary. Give at most six terms. Choose up to three paths from the catalog: the decision's implementation, a collaborator, and documentation or a test if relevant. Do not fill the list with related wrappers. An empty paths list is acceptable when uncertain.",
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
    const proposed = routing.terms.slice(0, 6);
    const technical = [
      ...new Set([
        ...proposed.flatMap((t) => (t.toLowerCase().match(/[\p{L}\p{N}_-]{2,50}/gu) || [])
          .flatMap((word) => word.includes("-") ? [word.replaceAll("-", ""), word] : [word])),
        ...termsOf(proposed.join(" ")),
      ].filter((word) => !stop.has(word))),
    ];
    ({ terms, ranked } = expandWithDocs(store, id, rev,
      technical.length ? technical : terms, excluded));
  }
  if (reuse && !discover) ({ terms, ranked } = expandWithDocs(store, id, rev, terms, excluded));
  if (follow && !ranked.length && last)
    ranked = store.find(id, rev, termsOf(last.question));
  const sameReading = mode === "explain" && last?.question === question;
  const selected = sameReading
    ? last
    : select(store, id, rev, ranked, chosen, lastAnswer, follow, terms);
  const edges = selected.edges;
  const refs =
    discover || reuse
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
    searchTerms: terms.slice(0, 14),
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
  const excerpts = witnesses(
    refs.filter((r) => !excluded.has(r.path)),
    terms,
  );
  if (!excerpts.length)
    throw new AppError(400, "Keep at least one source in this request.");
  const shared = new Set(excerpts.map((s) => s.path));
  const data = {
    level,
    version: rev,
    earlierDiscussion: discussion,
    excerpts,
    imports: edges.filter((e) => shared.has(e.src) && shared.has(e.dst)),
    question,
  };
  const answer = await ask(
    "Answer the latest question directly in plain English, explaining what happens and why. Trace the decisive branch and distinguish internal bookkeeping from the result delivered to the caller, where relevant. Preserve conditions and exceptions. Use earlier discussion only to resolve references. Write one to three short, non-repeating steps. Set each source to the ID of the exact excerpt demonstrating the claim. If a step relies on two separate ranges, explain each contribution in its own step. If the deciding rule is missing, return status missing with no steps and a specific gap. Otherwise return status answer and an empty gap. Do not claim tests ran. Next is an optional question or an empty string.",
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
    const ref = excerpts.find((r) => r.id === s.source);
    if (!ref || !s.explanation.trim()) return [];
    return {
      explanation: s.explanation.slice(0, 2600),
      path: ref.path,
      line: ref.first,
      end: ref.last,
      quote: ref.excerpt,
    };
  });
  if (!hasGap && !steps.length)
    throw new AppError(
      502,
      "The tutor could not tie its explanation to an original source range. The local reading is saved.",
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
