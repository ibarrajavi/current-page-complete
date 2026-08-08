# Current Page Complete

An Obsidian plugin that suggests completions for words that already appear in
the note you are editing. Nothing from other notes, no dictionaries, no network.
Notepad++ word completion, more or less.

## Behavior

- Suggestions appear after 2 typed characters (configurable).
- Candidates are words of 4+ characters found anywhere in the current note.
- Suggestions are grouped by the capitalization of the first letter you type:
  typing "net" only offers lowercase-led words like "networking", typing "Net"
  only offers capitalized ones like "Network". The "Match capitalization"
  setting additionally matches the case of the rest of the typed prefix.
- Ranked by how often the word appears in the note, then by shortest, then
  alphabetically.
- Silent inside code fences, inline code, YAML frontmatter, wikilinks, tags,
  URLs, and inline math, so it never competes with Obsidian's own suggesters.
- Enter or Tab accepts, arrows navigate, Escape dismisses. All of that comes
  free from `EditorSuggest`.

## Layout

```text
src/words.ts    tokenizer, word counts, ranking   
src/context.ts  where not to suggest              
src/main.ts     EditorSuggest, index cache, settings tab
```

## Setup

```bash
npm install
npm test          # vitest, covers words.ts and context.ts
npm run typecheck
```

Build into a vault directly by pointing esbuild at the plugin folder:

> Keep in mind:
>
> - The plugin folder must match the `manifest.json`'s `"id"` field: `current-page-complete`.
>
> - Use a test vault when developing or testing this plugin before using your real vault.

```bash
export OBSIDIAN_PLUGIN_DIR="/path/to/vault/.obsidian/plugins/current-page-complete"
npm run dev       # watch mode, writes main.js + manifest.json into the vault
npm run build     # minified, no sourcemap
```

Then enable it under Settings, Community plugins, Installed plugins. Reload the
plugin (or hit the reload command) after each rebuild.

## Known gaps

- Ranking ignores cursor proximity. Words near the cursor are usually the ones
  you want; sorting by distance from the cursor would likely feel better than
  sorting by frequency.
- The index is rebuilt from the whole note rather than updated incrementally.
  Fine into the tens of thousands of words, since rebuilds are throttled to at
  most one per 300ms while typing.
- No fuzzy or substring matching, prefix only. Deliberate.
- Selection replaces the typed prefix only. It will not extend over text to the
  right of the cursor.

## License

MIT
