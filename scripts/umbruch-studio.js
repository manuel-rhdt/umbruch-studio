#!/usr/bin/env node
// Builds a project folder to PDF or HTML, with the same pipeline as the page (public/pipeline.js):
//
//   umbruch-studio <folder> [-o <file.pdf|file.html>] [--watch]
//
// The folder is what the Studio exports (see public/workspace.js), but main.md is enough: without custom.css the
// document has the style default.css, and a style that is not in the folder is one of public/styles.
//
// The engine is public/umbruch if it is there (scripts/fetch-umbruch.sh). Else the release that package.json names is
// downloaded once. It is kept in the cache, with the web fonts and the citation locales that a document asked for, so
// that the next time nothing needs the network.
"use strict";
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const pub = (file) => path.join(root, "public", file);
const styles = require(pub("style-library.js")).fromFolder(path.join(root, "public")).files;

const USAGE = `usage: umbruch-studio <folder> [-o <file.pdf|file.html>] [--watch]

  <folder>      a project with main.md, such as one that Umbruch Studio exported
  -o, --output  the file to write; <folder>.pdf if it is not given
  -w, --watch   stay and build again after every change`;

const cacheDir = () => process.env.UMBRUCH_STUDIO_CACHE ||
  path.join(process.env.XDG_CACHE_HOME || (process.platform === "win32" && process.env.LOCALAPPDATA) || path.join(os.homedir(), ".cache"), "umbruch-studio");

// Written under another name first, so that an interrupted download is not taken for the file
function store(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}`, bytes);
  fs.renameSync(`${file}.${process.pid}`, file);
}

// `fetch` with a cache on the disk for the addresses of the pipeline, which name a commit or a version and never change
async function cachedFetch(url) {
  const file = path.join(cacheDir(), "web", crypto.createHash("sha256").update(url).digest("hex"));
  const pinned = /^https:\/\/cdn\.jsdelivr\.net\/(?:gh\/[^/]+\/[^/@]+@[\da-f]{40}|npm\/[^/@]+@\d+\.\d+\.\d+)\//.test(url);
  if (pinned && fs.existsSync(file)) return new Response(fs.readFileSync(file));
  const response = await fetch(url).catch((error) => {
    throw new Error(`${url} could not be loaded (${error.cause?.message ?? error.message})`);
  });
  if (!pinned || !response.ok) return response;
  const bytes = Buffer.from(await response.arrayBuffer());
  store(file, bytes);
  return new Response(bytes);
}

// The files of the project as the page keeps them, path -> { contents: base64 }: assets/, and the styles next to main.md
async function readFiles(folder) {
  const assets = require(pub("workspace-assets.js"));
  const files = new Map();
  const add = async (name) => files.set(name, await assets.asset(name, fs.readFileSync(path.join(folder, name))));
  const visit = async (dir) => {
    for (const entry of fs.readdirSync(path.join(folder, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const name = `${dir}/${entry.name}`;
      if (entry.isDirectory()) await visit(name);
      else if (entry.isFile() && assets.validPath(name)) await add(name);
    }
  };
  for (const name of fs.readdirSync(folder).sort()) if (assets.isStyleFile(name)) await add(name);
  if (fs.existsSync(path.join(folder, "assets"))) await visit("assets");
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
    const response = await cachedFetch(resource);
    if (!response.ok) throw new Error(`Could not load ${resource} (HTTP ${response.status}).`);
    return response.text();
  },
};

// the document of a folder, as the page has it: { source, name, customCss, files, ... }
async function readWorkspace(folder) {
  const workspace = require(pub("workspace.js"));
  const list = ["main.md", "settings.json", "custom.css"]
    .filter((name) => fs.existsSync(path.join(folder, name)))
    .map((name) => ({ name, text: fs.readFileSync(path.join(folder, name), "utf8") }));
  if (!list.some(({ name }) => name === "main.md")) throw new Error(`${folder} has no main.md`);
  const doc = workspace.adopt(workspace.parse(list), styles);
  const markdownPreprocessing = doc.markdownPreprocessing ?? true;
  return {
    source: doc.source,
    name: doc.name || path.basename(path.resolve(folder)),
    markdownPreprocessing,
    completeHtml: doc.completeHtml ?? !markdownPreprocessing,
    customCss: doc.customCss ?? "",
    files: await readFiles(folder),
  };
}

// The folder with umbruch_wasm.js
async function engineFolder(stderr) {
  if (fs.existsSync(pub("umbruch/umbruch_wasm_bg.wasm"))) return pub("umbruch");
  const version = require("../package.json").umbruch;
  const folder = path.join(cacheDir(), `umbruch-${version}`);
  if (fs.existsSync(path.join(folder, "umbruch_wasm_bg.wasm"))) return folder;
  const name = `umbruch-wasm-v${version}.tar.gz`;
  const url = `https://github.com/manuel-rhdt/umbruch/releases/download/v${version}/${name}`;
  stderr.write(`downloading umbruch ${version} (only this once)\n`);
  const download = async (address) => {
    const response = await cachedFetch(address);
    if (!response.ok) throw new Error(`${address} could not be loaded (HTTP ${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  };
  const [archive, sum] = await Promise.all([download(url), download(`${url}.sha256`)]);
  if (crypto.createHash("sha256").update(archive).digest("hex") !== sum.toString().trim().split(/\s/)[0]) throw new Error(`${name} does not have its checksum`);
  fs.mkdirSync(cacheDir(), { recursive: true });
  const temporary = fs.mkdtempSync(path.join(cacheDir(), "download-"));
  try {
    fs.writeFileSync(path.join(temporary, name), archive);
    execFileSync("tar", ["xzf", name], { cwd: temporary });
    const found = fs.readdirSync(temporary, { recursive: true }).find((file) => path.basename(file) === "umbruch_wasm_bg.wasm");
    if (!found) throw new Error(`${name} has no umbruch_wasm_bg.wasm`);
    const from = path.join(temporary, path.dirname(found));
    fs.writeFileSync(path.join(from, "package.json"), '{"type":"module"}\n');
    fs.renameSync(from === temporary ? temporary : from, folder);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
  return folder;
}

let engine;
async function renderPdf(html, stderr) {
  engine ??= (async () => {
    const folder = await engineFolder(stderr);
    const umbruch = await import(pathToFileURL(path.join(folder, "umbruch_wasm.js")).href);
    await umbruch.default({ module_or_path: fs.readFileSync(path.join(folder, "umbruch_wasm_bg.wasm")) });
    return umbruch;
  })();
  const umbruch = await engine.catch((error) => {
    engine = undefined; // --watch tries again
    throw error;
  });
  const result = umbruch.render(html);
  const output = { pdf: Buffer.from(result.pdf), pages: result.pages, log: result.log, error: result.error };
  result.free();
  return output;
}

// Writes the file: { output, errors, log, pages }
async function build(folder, out, stderr) {
  const workspace = await readWorkspace(folder);
  const pipeline = require(pub("pipeline.js"));
  const { html, errors, style } = await pipeline.build(workspace, { citationLoaders, styles });
  for (const error of errors) stderr.write(`[WARN markdown] ${error}\n`);
  const { unused } = require(pub("front-matter.js")).check(workspace.markdownPreprocessing ? workspace.source : "", style);
  for (const { name, meant } of unused) stderr.write(`[NOTE] front matter: the style does not show ${name}${meant ? ` (${meant}?)` : ""}\n`);

  if (/\.html$/i.test(out)) {
    fs.writeFileSync(out, html);
    return { output: out, errors, log: "" };
  }
  const fonts = await require(pub("web-fonts.js")).embed(html, { fetch: cachedFetch });
  for (const warning of fonts.warnings) stderr.write(`${warning}\n`);
  const result = await renderPdf(fonts.html, stderr);
  if (result.error) throw new Error(`umbruch: ${result.error}`);
  if (result.log) stderr.write(`${result.log}\n`);
  fs.writeFileSync(out, result.pdf);
  return { output: out, errors, log: result.log, pages: result.pages };
}

// Calls `changed` after a change in the folder to anything but the file `out`
function watch(folder, out, changed) {
  let timer;
  return fs.watch(folder, { recursive: true }, (event, name) => {
    if (name && path.resolve(folder, name) === path.resolve(out)) return;
    clearTimeout(timer);
    timer = setTimeout(changed, 50); // an editor can write a file in several steps
  });
}

// `argv` is process.argv without node and the script. Returns what `build` does; with --watch also `stop`.
async function run(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const args = [...argv];
  let out;
  let watching = false;
  const folders = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === "-h" || arg === "--help") {
      stdout.write(`${USAGE}\n`);
      return {};
    }
    if (arg === "-o" || arg === "--output") out = args.shift() ?? "";
    else if (arg === "-w" || arg === "--watch") watching = true;
    else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}\n${USAGE}`);
    else folders.push(arg);
  }
  if (folders.length !== 1) throw new Error(USAGE);
  const [folder] = folders;
  out ??= `${path.basename(path.resolve(folder))}.pdf`;
  if (!/\.(html|pdf)$/i.test(out)) throw new Error(`the output file must end in .html or .pdf: ${out}`);

  const once = async () => {
    const start = performance.now();
    const result = await build(folder, out, stderr);
    stdout.write(`wrote ${out} (${result.pages ? `${result.pages} ${result.pages === 1 ? "page" : "pages"}, ` : ""}${((performance.now() - start) / 1000).toFixed(1)} s)\n`);
    return result;
  };
  if (!watching) return once();

  // one build at a time; changes during one lead to one more
  let running;
  let again = false;
  const builds = () => {
    again = true;
    running ??= (async () => {
      while (again) {
        again = false;
        await once().catch((error) => stderr.write(`${error.message}\n`));
      }
      running = undefined;
    })();
    return running;
  };
  const watcher = watch(folder, out, builds);
  await builds();
  stdout.write(`watching ${folder}, Ctrl+C to stop\n`);
  return { output: out, stop: () => watcher.close() };
}

module.exports = { run, readWorkspace, citationLoaders, styles };

if (require.main === module) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
