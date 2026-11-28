// Some multilingual provider responses translate text even in quote fields.
// Ask for numbered witnesses, then supply the exact quoted text locally.
function numberedLines(text) {
  return text?.split("\n").map((line, index) => {
    const prefix = (index + 1) + " | ";
    return line.startsWith(prefix) ? line.slice(prefix.length) : "";
  }) ?? [];
}

function remove(properties, required, key) {
  delete properties[key];
  const index = required.indexOf(key);
  if (index >= 0) required.splice(index, 1);
}

const learnerProse = new Set(["finding", "needed", "summary", "why", "impact", "effortReason",
  "interpretation", "situation", "consequence", "explanation", "example", "rationale", "lesson", "basis", "question",
  "transferQuestion", "reason", "boundary", "principle", "change"]);
const requiredTeaching = new Set(["finding", "summary", "explanation", "example", "rationale", "lesson", "question"]);

export function hasChineseLearningProse(value) {
  if (Array.isArray(value)) return value.every(hasChineseLearningProse);
  if (!value || typeof value !== "object") return true;
  return Object.entries(value).every(([key, entry]) => {
    if (learnerProse.has(key) && typeof entry === "string") {
      if (!entry.trim()) return !requiredTeaching.has(key);
      const han = entry.match(/\p{Script=Han}/gu) ?? [];
      return new Set(han).size >= 4 && !/(.{1,5})\1{5,}/u.test(han.join(""));
    }
    return hasChineseLearningProse(entry);
  });
}

export function bilingualContract(schema, data) {
  const shape = structuredClone(schema);
  const instructions = [];
  const restore = [];
  const basis = shape.properties?.concepts?.items?.properties?.basis;
  if (basis) {
    for (const kind of ["rules", "facts"]) {
      const refs = basis.properties[kind].items;
      remove(refs.properties, refs.required, "quote");
    }
    const lines = numberedLines(data.numberedSource);
    instructions.push("In each basis.rules and basis.facts entry, return only the integer line selected from the numbered source. OwnIt fills the exact original quote. Do not output a quote field.");
    restore.push(result => {
      for (const { basis } of result.concepts) {
        for (const ref of [...basis.rules, ...basis.facts]) ref.quote = lines[ref.line - 1] ?? "";
      }
    });
  }
  if (shape.properties?.sourceQuote && shape.properties?.foundation) {
    const { properties, required } = shape;
    remove(properties, required, "sourceQuote");
    properties.sourceLine = { type: "integer" };
    required.push("sourceLine");
    const citations = properties.citations?.items;
    if (citations) remove(citations.properties, citations.required, "quote");
    const lines = citations ? numberedLines(data.artifact) : data.artifact?.split("\n") ?? [];
    instructions.push("Return sourceLine as the one-based line number in the supplied artifact, not sourceQuote. If citations is required, return objects with only line numbers, including sourceLine. OwnIt fills exact original quotes. Do not translate or reproduce source text in any citation field.");
    restore.push(result => {
      result.sourceQuote = lines[result.sourceLine - 1] ?? "";
      delete result.sourceLine;
      if (result.citations) for (const ref of result.citations) ref.quote = lines[ref.line - 1] ?? "";
    });
  }
  if (shape.properties?.quote && shape.properties?.signal && data.answerSegments?.length) {
    const { properties, required } = shape;
    remove(properties, required, "quote");
    properties.answerSpan = { type: "integer" };
    required.push("answerSpan");
    instructions.push("For the learner's reasoning, return answerSpan as the number of one supplied answer segment, not quote. OwnIt copies the exact segment.");
    restore.push(result => {
      result.quote = data.answerSegments.find(segment => segment.number === result.answerSpan)?.text ?? "";
      delete result.answerSpan;
    });
  }
  return { shape, instruction: instructions.join(" "), restore: result => {
    for (const bind of restore) bind(result);
    return result;
  } };
}
