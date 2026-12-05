// Cloze helpers: turning an example sentence into a fill-in-the-gap exercise.
// Kept free of React/React Native imports so it stays unit-testable.

export const CLOZE_GAP = '_____';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordPattern(word: string): RegExp {
  return new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi');
}

// A cloze only works if the target word actually appears in the sentence;
// otherwise there is nothing to blank out and the card would render the full
// sentence with a stray gap. Callers use this to fall back to another mode
// (e.g. irregular forms: "go" vs an example that says "went").
export function canCloze(word: string, sentence?: string | null): boolean {
  if (!word || !sentence) return false;
  return wordPattern(word).test(sentence);
}

// Split a sentence around the target word so the caller can render the gap.
// ALL occurrences are blanked: leaving a later one visible would give the
// answer away. `after` keeps any further gaps as literal text.
export function splitForCloze(
  sentence: string,
  word: string
): { before: string; after: string } {
  const blanked = sentence.replace(wordPattern(word), CLOZE_GAP);
  const parts = blanked.split(CLOZE_GAP);
  return {
    before: parts[0] ?? sentence,
    after: parts.length > 1 ? parts.slice(1).join(CLOZE_GAP) : '',
  };
}
