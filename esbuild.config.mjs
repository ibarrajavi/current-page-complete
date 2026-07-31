import esbuild from "esbuild";
import builtins from "builtin-modules";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const production = process.argv[2] === "production";

// Point this at <vault>/.obsidian/plugins/current-page-complete to build
// straight into the vault. Defaults to the repo root.
const outdir = process.env.OBSIDIAN_PLUGIN_DIR ?? ".";
fs.mkdirSync(outdir, { recursive: true });

// Keep manifest.json next to main.js wherever we are writing.
const manifestTarget = path.join(outdir, "manifest.json");
if (path.resolve(manifestTarget) !== path.resolve("manifest.json")) {
  fs.copyFileSync("manifest.json", manifestTarget);
}

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  outfile: path.join(outdir, "main.js"),
  bundle: true,
  format: "cjs",
  target: "es2020",
  platform: "browser",
  treeShaking: true,
  logLevel: "info",
  sourcemap: production ? false : "inline",
  minify: production,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtins,
  ],
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
