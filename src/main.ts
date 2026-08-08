import {
  App,
  Editor,
  EditorPosition,
  EditorSuggest,
  EditorSuggestContext,
  EditorSuggestTriggerInfo,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
} from "obsidian";

import { countWords, rank } from "./words";
import { isSuppressedContext } from "./context";

interface CurrentPageCompleteSettings {
  /** Characters typed before suggestions appear. */
  minPrefixLength: number;
  /** Shortest word worth putting in the index. */
  minWordLength: number;
  maxSuggestions: number;
  matchCase: boolean;
  allowInCodeBlocks: boolean;
  /** Minimum gap between full reindexes of the note, in milliseconds. */
  rebuildIntervalMs: number;
}

const DEFAULT_SETTINGS: CurrentPageCompleteSettings = {
  minPrefixLength: 2,
  minWordLength: 4,
  maxSuggestions: 8,
  matchCase: false,
  allowInCodeBlocks: false,
  rebuildIntervalMs: 300,
};

/** The partial word immediately to the left of the cursor. */
const WORD_BEFORE_CURSOR = /[\p{L}\p{N}][\p{L}\p{N}_'-]*$/u;

export default class CurrentPageCompletePlugin extends Plugin {
  settings: CurrentPageCompleteSettings = { ...DEFAULT_SETTINGS };
  private suggester!: CurrentPageSuggest;

  async onload(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    this.suggester = new CurrentPageSuggest(this.app, this);
    this.registerEditorSuggest(this.suggester);

    this.registerEvent(
      this.app.workspace.on("editor-change", () => this.suggester.markDirty()),
    );
    this.registerEvent(
      this.app.workspace.on("file-open", () => this.suggester.invalidate()),
    );

    this.addSettingTab(new CurrentPageCompleteSettingTab(this.app, this));
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.suggester.applySettings();
    this.suggester.invalidate();
  }
}

class CurrentPageSuggest extends EditorSuggest<string> {
  private counts = new Map<string, number>();
  private cacheKey: string | null = null;
  private dirty = true;
  private builtAt = 0;

  constructor(
    app: App,
    private plugin: CurrentPageCompletePlugin,
  ) {
    super(app);
    this.applySettings();
  }

  applySettings(): void {
    this.limit = this.plugin.settings.maxSuggestions;
  }

  /** The note changed; reindex on the next suggestion pass. */
  markDirty(): void {
    this.dirty = true;
  }

  /** Different note, or settings changed; throw the index away. */
  invalidate(): void {
    this.dirty = true;
    this.cacheKey = null;
    this.counts = new Map();
  }

  onTrigger(
    cursor: EditorPosition,
    editor: Editor,
    _file: TFile | null,
  ): EditorSuggestTriggerInfo | null {
    const { minPrefixLength, allowInCodeBlocks } = this.plugin.settings;

    const before = editor.getLine(cursor.line).slice(0, cursor.ch);
    const match = before.match(WORD_BEFORE_CURSOR);
    if (!match) return null;

    const query = match[0];
    if (query.length < minPrefixLength) return null;

    const suppressed = isSuppressedContext({
      getLine: (n) => editor.getLine(n),
      line: cursor.line,
      before,
      wordLength: query.length,
      allowInCodeBlocks,
    });
    if (suppressed) return null;

    return {
      start: { line: cursor.line, ch: cursor.ch - query.length },
      end: cursor,
      query,
    };
  }

  getSuggestions(context: EditorSuggestContext): string[] {
    this.ensureIndex(context);
    return rank(this.counts, context.query, {
      matchCase: this.plugin.settings.matchCase,
      limit: this.plugin.settings.maxSuggestions,
    });
  }

  renderSuggestion(word: string, el: HTMLElement): void {
    // setText rather than innerHTML: no injection surface, and it is what
    // Obsidian's own review tooling expects.
    el.setText(word);
  }

  selectSuggestion(word: string): void {
    const context = this.context;
    if (!context) return;

    context.editor.replaceRange(word, context.start, context.end);
    context.editor.setCursor({
      line: context.start.line,
      ch: context.start.ch + word.length,
    });
    this.close();
  }

  /**
   * Rebuild the word index at most once per rebuildIntervalMs while typing.
   * Being a few hundred milliseconds stale is harmless: the only word that
   * changed is the one under the cursor, and that one is excluded from results
   * anyway. Switching notes always forces a rebuild.
   */
  private ensureIndex(context: EditorSuggestContext): void {
    const key = context.file?.path ?? "\u0000no-file";
    const now = Date.now();
    const throttled = now - this.builtAt < this.plugin.settings.rebuildIntervalMs;

    const needsRebuild =
      key !== this.cacheKey || this.counts.size === 0 || (this.dirty && !throttled);
    if (!needsRebuild) return;

    this.counts = countWords(
      context.editor.getValue(),
      this.plugin.settings.minWordLength,
    );
    this.cacheKey = key;
    this.builtAt = now;
    this.dirty = false;
  }
}

class CurrentPageCompleteSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: CurrentPageCompletePlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Characters before suggesting")
      .setDesc("How much of a word to type before the list appears.")
      .addSlider((slider) =>
        slider
          .setLimits(1, 6, 1)
          .setValue(this.plugin.settings.minPrefixLength)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.minPrefixLength = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Shortest word to collect")
      .setDesc("Words shorter than this are ignored when scanning the note.")
      .addSlider((slider) =>
        slider
          .setLimits(2, 10, 1)
          .setValue(this.plugin.settings.minWordLength)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.minWordLength = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Suggestions shown")
      .addSlider((slider) =>
        slider
          .setLimits(3, 15, 1)
          .setValue(this.plugin.settings.maxSuggestions)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.maxSuggestions = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Match capitalization")
      .setDesc(
        "Suggestions are always grouped by the case of the first letter you type " +
          '("net" only offers "networking", "Net" only offers "Network"). ' +
          'On: also match the case of the rest of the word you\'ve typed so far.',
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.matchCase).onChange(async (value) => {
          this.plugin.settings.matchCase = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Suggest inside code blocks")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.allowInCodeBlocks)
          .onChange(async (value) => {
            this.plugin.settings.allowInCodeBlocks = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}
