/**
 * Word extraction and ranking. Pure functions, no Obsidian imports, so these
 * are the easy part to unit test.
 */

// A word starts with a letter or digit, then allows internal underscores,
// apostrophes and hyphens. Unicode-aware so accents and CJK are not shredded.
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}_'-]*/gu;

const TRAILING_JUNK_RE = /[-']+$/u;

export function tokenize(text: string, minLength: number): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(WORD_RE)) {
    const word = match[0].replace(TRAILING_JUNK_RE, "");
    if (word.length >= minLength) out.push(word);
  }
  return out;
}

/** Word -> occurrence count for the whole document. */
export function countWords(text: string, minLength: number): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of tokenize(text, minLength)) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

export interface RankOptions {
  matchCase: boolean;
  limit: number;
}

type LetterCase = "upper" | "lower" | "neutral";

/**
 * Case of a string's first character. "neutral" covers characters with no
 * case distinction (digits, punctuation, most CJK), which opt out of
 * capitalization grouping entirely.
 */
function firstCharCase(s: string): LetterCase {
  const ch = s.charAt(0);
  if (!ch) return "neutral";
  const upper = ch.toUpperCase();
  const lower = ch.toLowerCase();
  if (upper === lower) return "neutral";
  return ch === upper ? "upper" : "lower";
}

/**
 * Prefix match, then rank by frequency in the note, then by shortest, then
 * alphabetically. Candidates the same length as the query are dropped, since
 * completing "field" with "field" saves nobody any typing.
 *
 * Capitalization of the query's first letter partitions candidates: typing
 * "net" only offers lowercase-led words ("networking"), typing "Net" only
 * offers capitalized ones ("Network"). This runs regardless of matchCase,
 * which otherwise only governs the rest of the prefix comparison.
 */
export function rank(
  counts: Map<string, number>,
  query: string,
  options: RankOptions,
): string[] {
  if (query.length === 0) return [];

  const queryCase = firstCharCase(query);
  const needle = options.matchCase ? query : query.toLowerCase();
  const hits: Array<{ word: string; count: number }> = [];

  for (const [word, count] of counts) {
    if (word.length <= query.length) continue;
    if (queryCase !== "neutral" && firstCharCase(word) !== queryCase) continue;
    const candidate = options.matchCase ? word : word.toLowerCase();
    if (!candidate.startsWith(needle)) continue;
    hits.push({ word, count });
  }

  hits.sort(
    (a, b) =>
      b.count - a.count ||
      a.word.length - b.word.length ||
      a.word.localeCompare(b.word),
  );

  return hits.slice(0, options.limit).map((hit) => hit.word);
}
