#!/usr/bin/env node
// Builds a workspace folder to HTML or PDF with the same pipeline as the page (public/pipeline.js).
//
//   node scripts/helium.js <folder> [-o <file.html|file.pdf>]
//
// The folder is what the Studio exports: main.md (required), template.html, style.css, custom.css
// and settings.json (optional; without them the template that settings.json names, or the default one) and the files under assets/ (images, the bibliography, a .csl style).
// The PDF needs the umbruch package in public/umbruch (scripts/fetch-umbruch.sh); the citations need
// `npm ci` (citeproc and citation-js) and, for a language other than English, the network (CSL locales).
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const pub = (file) => path.join(root, "public", file);

function usage() {
  return "usage: node scripts/helium.js <folder> [-o <file.html|file.pdf>]";
}

// the files under assets/ as the page keeps them: path -> { contents: base64 }
async function readAssets(folder, assets) {
  const files = new Map();
  const visit = async (dir, prefix) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const relative = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await visit(path.join(dir, entry.name), relative);
      else if (entry.isFile() && assets.validPath(relative)) files.set(relative, await assets.asset(relative, fs.readFileSync(path.join(dir, entry.name))));
    }
  };
  await visit(path.join(folder, "assets"), "assets");
  return files;
}

// how citeproc-js, BibTeX and the CSL files are loaded here: from node_modules, public/csl, and jsDelivr
const citationLoaders = {
  loadCSL: async () => require("citeproc"),
  loadBibtex: async () => {
    const { Cite } = require("@citation-js/core");
    require("@citation-js/plugin-bibtex");
    return (text) => new Cite(text).data;
  },
  load: async (resource) => {
    if (!/^https:/.test(resource)) return fs.readFileSync(pub(resource), "utf8");
    const response = await fetch(resource);
    if (!response.ok) throw new Error(`Could not load ${resource} (HTTP ${response.status}).`);
    return response.text();
  },
};

// the workspace of a folder, as the page has it: { source, name, templateHtml, template, styleValues, files }
async function readWorkspace(folder) {
  const workspace = require(pub("workspace.js"));
  const assets = require(pub("workspace-assets.js"));
  require(pub("default-template.js"));
  for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(pub(`templates/${file}.js`));

  const list = ["main.md", "template.html", "style.css", "settings.json", "custom.css"]
    .filter((name) => fs.existsSync(path.join(folder, name)))
    .map((name) => ({ name, text: fs.readFileSync(path.join(folder, name), "utf8") }));
  if (!list.some(({ name }) => name === "main.md")) throw new Error(`${folder} has no main.md`);
  const changes = workspace.parse(list);
  const templates = globalThis.HELIUM_TEMPLATES;
  const builtIn = templates.find((t) => t.id === changes.templateId) ?? templates.find((t) => t.id === "default");
  return {
    source: changes.source,
    name: changes.name || path.basename(path.resolve(folder)),
    templateHtml: changes.templateHtml ?? builtIn.html,
    template: changes.template ?? builtIn.css,
    styleValues: changes.styleValues ?? {},
    markdownPreprocessing: changes.markdownPreprocessing ?? true,
    completeHtml: changes.completeHtml ?? (changes.markdownPreprocessing === false),
    customCss: changes.customCss ?? "",
    files: await readAssets(folder, assets),
  };
}

async function renderPdf(html) {
  const wasm = pub("umbruch/umbruch_wasm_bg.wasm");
  if (!fs.existsSync(wasm)) throw new Error("public/umbruch is missing (run scripts/fetch-umbruch.sh)");
  const umbruch = await import(pathToFileURL(pub("umbruch/umbruch_wasm.js")).href);
  await umbruch.default({ module_or_path: fs.readFileSync(wasm) });
  const result = umbruch.render(html);
  const output = { pdf: Buffer.from(result.pdf), pages: result.pages, log: result.log, error: result.error };
  result.free();
  return output;
}

// Returns { output, errors, log } and writes the file; `argv` is process.argv without node and the script.
async function run(argv, { stderr = process.stderr } = {}) {
  const args = [...argv];
  let out;
  const folders = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === "-o" || arg === "--output") out = args.shift();
    else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}\n${usage()}`);
    else folders.push(arg);
  }
  if (folders.length !== 1) throw new Error(usage());
  const folder = folders[0];
  out ??= `${path.basename(path.resolve(folder))}.pdf`;
  if (!/\.(html|pdf)$/i.test(out)) throw new Error(`the output file must end in .html or .pdf: ${out}`);

  const workspace = await readWorkspace(folder);
  const pipeline = require(pub("pipeline.js"));
  const { html, errors } = await pipeline.build(workspace, { citationLoaders });
  for (const error of errors) stderr.write(`[WARN markdown] ${error}\n`);
  const { unused } = require(pub("front-matter.js")).check(workspace.markdownPreprocessing ? workspace.source : "", workspace.templateHtml);
  for (const { name, meant } of unused) stderr.write(`[NOTE] front matter: the template does not use ${name}${meant ? ` (${meant}?)` : ""}\n`);

  if (/\.html$/i.test(out)) {
    fs.writeFileSync(out, html);
    return { output: out, errors, log: "" };
  }
  const fonts = await require(pub("google-fonts.js")).embed(html);
  for (const warning of fonts.warnings) stderr.write(`${warning}\n`);
  const result = await renderPdf(fonts.html);
  if (result.error) throw new Error(`umbruch: ${result.error}`);
  if (result.log) stderr.write(`${result.log}\n`);
  fs.writeFileSync(out, result.pdf);
  return { output: out, errors, log: result.log, pages: result.pages };
}

module.exports = { run, readWorkspace, citationLoaders };

if (require.main === module) {
  run(process.argv.slice(2)).then(
    ({ output, pages }) => console.log(`wrote ${output}${pages ? ` (${pages} pages)` : ""}`),
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
