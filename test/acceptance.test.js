// The acceptance test of docs/pipeline.md ("Tests"): whole workspaces, built by the command line to HTML and PDF.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { run } = require("../scripts/helium.js");

const hasUmbruch = fs.existsSync(path.join(__dirname, "../public/umbruch/umbruch_wasm_bg.wasm"));
const skip = hasUmbruch ? false : "public/umbruch is missing (run scripts/fetch-umbruch.sh)";

function workspace(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helium-acceptance-"));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const collect = () => {
  const messages = [];
  return { messages, io: { stderr: { write: (text) => messages.push(text.trim()) } } };
};
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#cde"/></svg>';

const article = {
  "main.md": `---
template: assets/shell/article.html
defaults: assets/defaults.yaml
css: [assets/print.css]
title: A report on boxes
author: [Ada Example, {name: Bo Example, affiliation: Institute of Boxes}]
---

# Introduction

![A box](assets/img/box.svg)

![A box that is gone](assets/img/gone.png)
`,
  "assets/defaults.yaml": "lang: de\n",
  "assets/shell/article.html": "<article class=\"report\">\n$header()$$footer()$<main>\n$body$</main>\n</article>\n",
  "assets/shell/footer.html": "<footer>$pagetitle$ ($lang$)</footer>\n",
  "assets/print.css": "@page { size: A5; }\narticle.report { background: url(img/box.svg); }\n",
  "assets/img/box.svg": svg,
};

test("acceptance, files: a custom shell, a print style sheet and a subfolder image, in HTML and PDF; a missing file is flagged", async () => {
  const dir = workspace(article);
  const { messages, io } = collect();
  const html = path.join(dir, "out.html");
  const result = await run([dir, "-o", html], io);
  const text = fs.readFileSync(html, "utf8");
  assert.match(text, /<html lang="de">/);
  assert.match(text, /<article class="report">\n<header>\n<h1 class="title">A report on boxes<\/h1>/);
  assert.match(text, /<footer>A report on boxes \(de\)<\/footer>\n<main>/);
  assert.match(text, /<img src="data:image\/svg\+xml;base64,/);
  assert.match(text, /@page \{ size: A5; \}\narticle\.report \{ background: url\("data:image\/svg\+xml;base64,/);
  assert.ok(text.indexOf("size: A5") > text.indexOf("<style>"), "the print sheet is in the document");
  assert.deepEqual(result.errors.length, 1, result.errors.join("\n"));
  assert.match(messages.join("\n"), /\[WARN markdown\] .*assets\/img\/gone\.png|image/i);
});

test("acceptance, files: the same workspace as a PDF", { skip }, async () => {
  const dir = workspace(article);
  const out = path.join(dir, "out.pdf");
  const { io } = collect();
  const result = await run([dir, "-o", out], io);
  assert.equal(fs.readFileSync(out).subarray(0, 5).toString(), "%PDF-");
  assert.ok(result.pages >= 1);
});

const paper = {
  "main.md": `---
title: Gauss and friends
bibliography: assets/refs.bib
---

# Results {#sec-results}

Gauss [@gauss1809, p. 3] showed that

$$ \\int e^{-x^2}\\,dx = \\sqrt\\pi \\label{eq:gauss} $$

and [](#eq:gauss) in [](#sec-results) is cited again by @gauss1809 and [@nobody].
`,
  "assets/refs.bib": "@book{gauss1809, author = {Gau{\\ss}, Carl Friedrich}, title = {Theoria motus}, publisher = {Perthes}, year = 1809}\n",
};

test("acceptance, risky stages: .bib citations, a labelled equation and cross-references, in HTML and PDF", async () => {
  const dir = workspace(paper);
  const { messages, io } = collect();
  const html = path.join(dir, "out.html");
  const result = await run([dir, "-o", html], io);
  const text = fs.readFileSync(html, "utf8");
  assert.match(text, /\(<a [^>]*href="#ref-gauss[^>]*>Gauß, 1809, p\. 3<\/a>\)/);
  assert.match(text, /\(<a [^>]*href="#ref-gauss[^>]*>Gauß, 1809<\/a>\)/);
  assert.match(text, /role="doc-bibliography"/);
  assert.match(text, /id="eq:gauss"/);
  assert.doesNotMatch(text, /\\label/);
  assert.match(text, /<a[^>]*href="#eq:gauss"/);
  assert.match(text, /<a[^>]*href="#sec-results"/);
  assert.deepEqual(result.errors, ["citation: unknown key @nobody"]);
  assert.deepEqual(messages, ["[WARN markdown] citation: unknown key @nobody"]);
});

test("acceptance, risky stages: the same workspace as a PDF", { skip }, async () => {
  const dir = workspace(paper);
  const out = path.join(dir, "out.pdf");
  const { io } = collect();
  const result = await run([dir, "-o", out], io);
  assert.equal(fs.readFileSync(out).subarray(0, 5).toString(), "%PDF-");
  assert.ok(result.pages >= 1);
});
