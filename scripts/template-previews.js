#!/usr/bin/env node
// Paints the pictures of the template chooser: the first page of each template's example, with umbruch from
// public/umbruch. Run it after changing a template or its example (a test says when):
//   node scripts/template-previews.js
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const pub = path.join(__dirname, "../public");
const dir = path.join(pub, "templates/previews");
const WIDTH = 300; // pixels: the chooser shows them half as wide

globalThis.window ??= globalThis;
require(path.join(pub, "example.js"));
require(path.join(pub, "default-template.js"));
for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(path.join(pub, "templates", `${file}.js`));
const templates = globalThis.HELIUM_TEMPLATES.map(({ id, name, html, css, example = globalThis.HELIUM_EXAMPLE, exampleCss = "", files = {} }) => ({ id, name, html, css, example, exampleCss, files }));

// what the pictures were made from, to notice when they are out of date
const sources = () => Object.fromEntries(templates.map(({ id, html, css, example, exampleCss, files }) =>
  [id, crypto.createHash("sha256").update(`${html}\n${css}\n${example}\n${exampleCss}${Object.values(files).join("\n")}`).digest("hex").slice(0, 16)]));

async function main() {
  const umbruch = await import(pathToFileURL(path.join(pub, "umbruch/umbruch_wasm.js")).href);
  await umbruch.default({ module_or_path: fs.readFileSync(path.join(pub, "umbruch/umbruch_wasm_bg.wasm")) });
  const { build } = require(path.join(pub, "pipeline.js"));
  fs.mkdirSync(dir, { recursive: true });
  const assets = require(path.join(pub, "workspace-assets.js"));
  const { citationLoaders } = require("./helium.js");
  for (const { id, name, html: templateHtml, css, example, exampleCss, files: texts } of templates) {
    const files = new Map((await assets.fromTexts(texts)).map((file) => [file.path, file]));
    // (an example with CSS of its own has a second picture: the template on its own looks different)
    for (const [file, customCss] of [[id, ""], ...(exampleCss ? [[`${id}-example`, exampleCss]] : [])]) {
      const { html } = await build({ source: example, name, templateHtml, template: css, customCss, files }, { citationLoaders });
      const width = id === "slides" ? 160 : /--page-size: A5/.test(customCss) ? 148 : 210; // of the page, in mm
      const result = umbruch.render_png(html, 1, (WIDTH / width) * 25.4);
      if (result.error) throw new Error(`${file}: ${result.error}`);
      fs.writeFileSync(path.join(dir, `${file}.png`), result.png);
      console.log(`${file}.png ${result.png.length} bytes`);
      result.free();
    }
  }
  fs.writeFileSync(path.join(dir, "sources.json"), `${JSON.stringify(sources(), null, 2)}\n`);
}

module.exports = { sources, dir };
if (require.main === module) main();
