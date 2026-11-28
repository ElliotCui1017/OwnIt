const words = new Intl.Segmenter("zh", { granularity: "word" });

export function hasSixWords(text) {
  if (!/\p{Script=Han}/u.test(text)) return text.trim().split(/\s+/u).length >= 6;
  let count = 0;
  for (const segment of words.segment(text)) {
    if (segment.isWordLike && ++count >= 6) return true;
  }
  return false;
}

export function reasoningSpans(answer) {
  return answer.split(/(?<=[。！？])\s*|(?<=[.!?])\s+|\n/u).filter(segment => segment.trim());
}
