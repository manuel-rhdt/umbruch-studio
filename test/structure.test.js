// The HTML of a document (public/structure.js), from the front matter and the text
const test = require("node:test");
const assert = require("node:assert/strict");
const markdown = require("../public/markdown.js");
const { page } = require("../public/structure.js");
const { library, build, customCss } = require("./library-helpers.js");

const of = (source) => page(markdown.pageVariables(markdown.renderBody(source)));

test("a field is inline Markdown, a text of several lines block Markdown, and a list is a list", () => {
  const v = markdown.pageVariables(markdown.renderBody(`---
title: 'On $x<y$ & *more*'
author: [A, {name: B, affiliation: C}]
abstract: One *line*.
note: |
  Block *text*.
to: [Ada, "*Bo*"]
from: { name: X, address: [a, 10115] }
draft: true
empty:
---
body
`));
  assert.match(v.title, /^On <math.*&amp; <em>more<\/em>$/s);
  assert.deepEqual(v.author, [{ name: "A" }, { name: "B", affiliation: "C" }]);
  assert.equal(v.abstract, "One <em>line</em>.");
  assert.equal(v.note, "<p>Block <em>text</em>.</p>\n");
  assert.deepEqual(v.to, ["Ada", "<em>Bo</em>"]);
  assert.deepEqual(v.from, { name: "X", address: ["a", "10115"] });
  assert.equal(v.draft, true);
  assert.ok(!("empty" in v));
  assert.equal(v.body, "<p>body</p>\n");
});

test("only what the document has is in the HTML", () => {
  assert.equal(of("Text\n"), "<main>\n<p>Text</p>\n</main>\n");
  assert.equal(of("---\nlang: de\nbibliography: x.bib\ntitle:\nauthor: []\ndraft: false\n---\nText\n"), "<main>\n<p>Text</p>\n</main>\n");
});

test("the fields with a place of their own, in one order", () => {
  assert.equal(of(`---
abstract: Short.
date: D
subtitle: S
title: T
author: [A, {name: B, affiliation: C, email: b@e.org, orcid: 1}]
---
x
`), `<header>
<h1 class="title">T</h1>
<p class="subtitle">S</p>
<div class="authors">
<span class="author">
<span class="name">A</span>
</span>
<span class="author">
<span class="name">B</span>
<span class="affiliation">C</span>
<span class="email"><a href="mailto:b@e.org">b@e.org</a></span>
<span class="field field-orcid">1</span>
</span>
</div>
<p class="date">D</p>
<div class="abstract">
<div class="abstract-title"></div>
Short.
</div>
</header>
<main>
<p>x</p>
</main>
`);
});

test("the sender and the recipient of a letter", () => {
  const html = of("---\nfrom: { name: Ada, address: [Street 1, 10115 Berlin], phone: '030', email: a@e.org }\nto: [Bo, Street 2]\nsubject: Hi\n---\nx\n");
  assert.match(html, /<div class="letterhead">\n<div class="name">Ada<\/div>\n<div class="contact">\nStreet 1<br>\n10115 Berlin<br>\n030<br>\n<a href="mailto:a@e\.org">a@e\.org<\/a>\n<\/div>\n<\/div>/);
  assert.match(html, /<div class="address">\n<div class="return">Ada · Street 1 · 10115 Berlin<\/div>\n<div class="to">Bo<br>Street 2<\/div>\n<\/div>\n<p class="subject">Hi<\/p>/);
  assert.match(of("---\nfrom: Ada\nto: Bo\n---\nx\n"), /<div class="name">Ada<\/div>[^]*<div class="return">Ada<\/div>\n<div class="to">Bo<\/div>/);
  assert.doesNotMatch(of("---\nto: Bo\n---\nx\n"), /letterhead|return/);
});

test("any other field is an element with its name, also lists and maps", () => {
  assert.equal(of("---\nversion: 3\ndraft: true\nkey words: [a, '*b*']\nfunding: { agency: DFG, grant: 1 }\n---\nx\n"), `<header>
<div class="field field-version">3</div>
<div class="field field-draft"></div>
<div class="field field-key-words">
<div class="field field-item">a</div>
<div class="field field-item"><em>b</em></div>
</div>
<div class="field field-funding">
<div class="field field-agency">DFG</div>
<div class="field field-grant">1</div>
</div>
</header>
<main>
<p>x</p>
</main>
`);
  // values of a kind that the place does not expect do not break the page
  for (const value of ["{ a: 1 }", "[[1, 2], { b: 2 }]", "true", "3"]) {
    for (const name of ["title", "date", "abstract", "author", "from", "to", "x"]) assert.match(of(`---\n${name}: ${value}\n---\nx\n`), /<main>\n<p>x<\/p>\n<\/main>/, `${name}: ${value}`);
  }
  assert.doesNotMatch(of('---\n"a\\"><script>": 1\ntitle: "<script>x</script>"\n---\nx\n').split("<main>")[0], /class="[^"]*<script/);
});

test("the HTML is the same with every style, and for HTML input it is <main>", async () => {
  const source = "---\ntitle: T\nauthor: A\ntoc: true\nversion: 3\n---\n\n## A\n\nText\n";
  const bodies = await Promise.all(library.styles.map(async ({ id }) => (await build(source, customCss(id))).html.match(/<body[^>]*>([^]*)<\/body>/)[1]));
  assert.equal(new Set(bodies).size, 1);
  assert.match(bodies[0], /<\/header>\n<nav class="toc" role="doc-toc">\n<p class="toc-title"><\/p>\n/);
  const { html } = await build("<p>Raw</p>", "", { markdownPreprocessing: false, completeHtml: false });
  assert.match(html, /<main>\n<p>Raw<\/p>\n<\/main>/);
});
