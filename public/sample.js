export const sample = {
  name: "quote-cache.js",
  goal: "Maintain this code safely",
  source: `// Cache a shipping quote for a short window.
export function quoteReader(fetchQuote, ttlMs) {
  const cache = new Map();

  return async function read(zone, now) {
    const entry = cache.get(zone);
    if (entry && now < entry.expiresAt) {
      return entry.price;
    }

    const price = await fetchQuote(zone);
    cache.set(zone, { price, expiresAt: now + ttlMs });
    return price;
  };
}`,
};
