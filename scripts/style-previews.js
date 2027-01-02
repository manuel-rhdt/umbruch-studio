#!/usr/bin/env node
// Paints the pictures of the style chooser: the first page of each style's example, with umbruch from
// public/umbruch. Run it after changing a style or its example (a test says when):
//   node scripts/style-previews.js
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const pub = path.join(__dirname, "../public");
const dir = path.join(pub, "styles/previews");
const WIDTH = 300; // pixels: the chooser shows them half as wide

const library = require(path.join(pub, "style-library.js")).fromFolder(pub);

// what the pictures were made from, to notice when they are out of date
const sources = () => Object.fromEntries(library.styles.map(({ id, file }) => {
  const { source, customCss, assets } = library.examples[id];
  const texts = [library.files.get(file), library.files.get("blocks.css"), source, customCss, ...Object.values(assets)];
  return [id, crypto.createHash("sha256").update(texts.join("\n")).digest("hex").slice(0, 16)];
}));

async function main() {
  const umbruch = await import(pathToFileURL(path.join(pub, "umbruch/umbruch_wasm.js")).href);
  await umbruch.default({ module_or_path: fs.readFileSync(path.join(pub, "umbruch/umbruch_wasm_bg.wasm")) });
  const { build } = require(path.join(pub, "pipeline.js"));
  fs.mkdirSync(dir, { recursive: true });
  const assets = require(path.join(pub, "workspace-assets.js"));
  const { citationLoaders } = require("./umbruch-studio.js");
  for (const { id, file } of library.styles) {
    const { source, customCss: exampleCss, assets: texts } = library.examples[id];
    const files = new Map((await assets.fromTexts(texts)).map((asset) => [asset.path, asset]));
    const plain = `@import "${file}";`;
    // (an example with CSS of its own has a second picture: the style on its own looks different)
    for (const [name, customCss] of [[id, plain], ...(exampleCss.trim() === plain ? [] : [[`${id}-example`, exampleCss]])]) {
      const { html } = await build({ source, name: id, customCss, files }, { citationLoaders, styles: library.files });
      const width = id === "slides" ? 160 : /--page-size: A5/.test(customCss) ? 148 : 210; // of the page, in mm
      const result = umbruch.render_png(html, 1, (WIDTH / width) * 25.4);
      if (result.error) throw new Error(`${name}: ${result.error}`);
      fs.writeFileSync(path.join(dir, `${name}.png`), result.png);
      console.log(`${name}.png ${result.png.length} bytes`);
      result.free();
    }
  }
  fs.writeFileSync(path.join(dir, "sources.json"), `${JSON.stringify(sources(), null, 2)}\n`);
}

module.exports = { sources, dir };
if (require.main === module) main();
