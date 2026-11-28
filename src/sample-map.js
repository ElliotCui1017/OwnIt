// In-repository starter for the exact public artifact and maintenance goal.
export const sampleMap = {
  summary:
    "The cache can reuse a shipping quote until its deadline. Trace a boundary before changing the cache.",
  concepts: [
    {
      title: "Quote expiry",
      sourceLine: 7,
      question:
        "A quote is cached for zone A with expiresAt = 150. A request for A arrives at now = 150. Does the original code reuse that quote or call fetchQuote? Which part of the condition decides?",
      taskType: "Predict",
      requires: [],
      importance: "core",
      treatment: "essential",
      why: "A maintainer owns whether a given quote can still be served.",
      impact:
        "Reusing an expired price can show a customer an incorrect quote.",
      effort: "small",
      effortReason: "Trace the existence check and one comparison.",
    },
    {
      title: "Storage per zone",
      sourceLine: 12,
      question:
        "Two zones can have different prices. What would change if every cache write and lookup used the same fixed key?",
      taskType: "Predict",
      requires: [],
      importance: "supporting",
      treatment: "learn",
      why: "Keeping zone entries separate protects one quote from overwriting another.",
      impact: "A shared key could give a customer the wrong zone’s price.",
      effort: "small",
      effortReason: "Compare two writes and a read.",
    },
    {
      title: "Local variable naming",
      sourceLine: 11,
      question:
        "If the local variable price is renamed consistently, what behavior remains observable at the caller?",
      taskType: "Explain",
      requires: [],
      importance: "supporting",
      treatment: "delegate",
      why: "A mechanical local rename can be reviewed as a small, reversible diff.",
      impact:
        "Verify all references were renamed together and the return value is unchanged.",
      effort: "small",
      effortReason: "One declaration and its references need checking.",
    },
  ],
};
