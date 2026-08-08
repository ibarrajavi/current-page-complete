import { describe, expect, it } from "vitest";
import { countWords, rank, tokenize } from "./words";
import { inFencedCode, inFrontmatter, isSuppressedContext } from "./context";

const lines = (text: string) => {
  const arr = text.split("\n");
  return (n: number) => arr[n] ?? "";
};

describe("tokenize", () => {
  it("keeps internal punctuation and drops trailing punctuation", () => {
    expect(tokenize("well-known, don't isn't-", 3)).toEqual([
      "well-known",
      "don't",
      "isn't",
    ]);
  });

  it("respects the minimum length", () => {
    expect(tokenize("a an and ands", 3)).toEqual(["and", "ands"]);
  });

  it("handles accented and non-Latin text", () => {
    expect(tokenize("résumé 日本語テキスト", 3)).toEqual(["résumé", "日本語テキスト"]);
  });
});

describe("rank", () => {
  const counts = countWords(
    "release release releases relegate rel pipeline",
    3,
  );

  it("orders by frequency, then by length", () => {
    // "release" wins on frequency. "releases" and "relegate" tie on length,
    // so the alphabetical tiebreak decides.
    expect(rank(counts, "rel", { matchCase: false, limit: 5 })).toEqual([
      "release",
      "releases",
      "relegate",
    ]);
  });

  it("never suggests the query itself", () => {
    expect(rank(counts, "release", { matchCase: false, limit: 5 })).toEqual([
      "releases",
    ]);
  });

  it("honors matchCase for the rest of the prefix, within the capitalization group", () => {
    const c = countWords("Fieldwork FIELDwork", 3);
    expect(rank(c, "Fie", { matchCase: true, limit: 5 })).toEqual([
      "Fieldwork",
    ]);
    expect(rank(c, "Fie", { matchCase: false, limit: 5 }).sort()).toEqual([
      "FIELDwork",
      "Fieldwork",
    ]);
  });

  it("groups suggestions by the query's leading capitalization", () => {
    const c = countWords("Network networking", 3);
    expect(rank(c, "net", { matchCase: false, limit: 5 })).toEqual([
      "networking",
    ]);
    expect(rank(c, "Net", { matchCase: false, limit: 5 })).toEqual([
      "Network",
    ]);
  });

  it("does not group by case when the query's first character is neutral", () => {
    const c = countWords("1Cathode 1cathode", 4);
    expect(rank(c, "1cat", { matchCase: false, limit: 5 }).sort()).toEqual([
      "1Cathode",
      "1cathode",
    ]);
  });
});

describe("context suppression", () => {
  it("detects open frontmatter", () => {
    const doc = lines("---\ntags: a\n---\nbody");
    expect(inFrontmatter(doc, 1)).toBe(true);
    expect(inFrontmatter(doc, 3)).toBe(false);
  });

  it("detects fenced code", () => {
    const doc = lines("text\n```ts\nconst x = 1\n```\nafter");
    expect(inFencedCode(doc, 2)).toBe(true);
    expect(inFencedCode(doc, 4)).toBe(false);
  });

  it("stays out of wikilinks, tags and URLs", () => {
    const base = {
      getLine: lines("body"),
      line: 0,
      allowInCodeBlocks: false,
    };
    const check = (before: string, wordLength: number) =>
      isSuppressedContext({ ...base, before, wordLength });

    expect(check("see [[rel", 3)).toBe(true);
    expect(check("tagged #rel", 3)).toBe(true);
    expect(check("https://exam", 4)).toBe(true);
    expect(check("plain rel", 3)).toBe(false);
  });

  it("stays out of inline code", () => {
    const base = { getLine: lines("body"), line: 0, allowInCodeBlocks: false };
    expect(isSuppressedContext({ ...base, before: "use `rel", wordLength: 3 })).toBe(
      true,
    );
    expect(
      isSuppressedContext({ ...base, before: "use `x` rel", wordLength: 3 }),
    ).toBe(false);
  });
});
