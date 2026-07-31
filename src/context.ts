/**
 * Deciding when NOT to suggest. This is where most of the perceived quality
 * lives: a suggester that fires inside a wikilink or a code fence feels broken
 * even when the completions themselves are correct.
 *
 * Takes a getLine accessor rather than the document text so the hot path never
 * splits the whole note on every keystroke.
 */

export type GetLine = (n: number) => string;

const FENCE_RE = /^\s{0,3}(```|~~~)/;

/** Inside YAML frontmatter, where Obsidian owns property autocomplete. */
export function inFrontmatter(getLine: GetLine, line: number): boolean {
  if (getLine(0)?.trim() !== "---") return false;
  for (let i = 1; i <= line; i++) {
    if (getLine(i)?.trim() === "---") return false; // closed before the cursor
  }
  return true;
}

/** Inside a fenced code block. Counts fence toggles above the cursor. */
export function inFencedCode(getLine: GetLine, line: number): boolean {
  let open = false;
  for (let i = 0; i < line; i++) {
    if (FENCE_RE.test(getLine(i) ?? "")) open = !open;
  }
  return open;
}

/** Inside inline code: an odd number of backticks earlier on the line. */
export function inInlineCode(before: string): boolean {
  const ticks = before.match(/`/g)?.length ?? 0;
  return ticks % 2 === 1;
}

export interface SuppressArgs {
  getLine: GetLine;
  line: number;
  /** Text on the current line up to the cursor, including the partial word. */
  before: string;
  /** Length of the partial word being typed. */
  wordLength: number;
  allowInCodeBlocks: boolean;
}

export function isSuppressedContext(args: SuppressArgs): boolean {
  const { getLine, line, before, wordLength, allowInCodeBlocks } = args;

  if (inFrontmatter(getLine, line)) return true;
  if (!allowInCodeBlocks && inFencedCode(getLine, line)) return true;
  if (inInlineCode(before)) return true;

  // Everything on the line before the partial word.
  const head = before.slice(0, before.length - wordLength);

  if (/\[\[[^\]\n]*$/.test(head)) return true; // wikilink, Obsidian's suggester
  if (/[#@]$/.test(head)) return true; // tag or mention
  if (/https?:\/\/\S*$/.test(head)) return true; // inside a URL
  if (/\$[^$\n]*$/.test(head)) return true; // inline math

  return false;
}
