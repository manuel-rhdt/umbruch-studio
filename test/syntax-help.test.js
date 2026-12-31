// The syntax reference (public/syntax-help.js): what it offers works, and goes to the right place of the text.
const test = require("node:test");
const assert = require("node:assert/strict");
const { GROUPS, place } = require("../public/syntax-help.js");
const pipeline = require("../public/pipeline.js");
const assets = require("../public/workspace-assets.js");
const { citationLoaders } = require("../scripts/helium.js");
require("../public/default-template.js");

const entries = GROUPS.flatMap((group) => group.entries);
const entry = (name) => entries.find((e) => e.name === name).text;
const build = async (source) => {
  const files = new Map((await assets.fromTexts({
    "assets/refs.bib": "@book{key, author = {Example, Ada}, title = {A Book}, year = 2001}",
    "assets/picture.png": "x",
  })).map((file) => [file.path, file]));
  const { css: template, html: templateHtml } = globalThis.HELIUM_TEMPLATES.find(({ id }) => id === "default");
  return pipeline.build({ source, name: "t", template, templateHtml, files }, { citationLoaders });
};

test("syntax: every entry is understood, and does what it says", async () => {
  const expected = {
    Bold: /<strong>bold/, Italic: /<em>italic/, Code: /<code>code/, Link: /<a href="https:\/\/example\.org"/, Footnote: /class="footnote"/,
    "Small capitals": /class="smallcaps"/, Highlighted: /class="mark"/, Section: /<h2 id="sec-name"/, Subsection: /<h3/,
    "Section without a number": /<h2[^>]*class="unnumbered"/, Appendix: /<h2[^>]*class="appendix"/, List: /<ul>[^]*<ul>/, "Numbered list": /<ol>/,
    Definitions: /<dl>/, Quotation: /<blockquote>/, "Code block": /class="codeblock [^]*syntax-/, "Two columns": /class="column"[^]*class="column"/,
    "In the text": /<math/, "Numbered equation": /class="equation" id="eq-name"/, "Several lines": /<mtable/, Macro: /<main>/,
    Theorem: /class="theorem" id="thm-name"/, Proof: /class="proof"/, Figure: /<figure class="figure" id="fig-name"/, Table: /class="table" id="tbl-name"[^]*<table/,
    Note: /class="note"/, "To an equation, a figure, ...": /class="xref xref-eq" href="#eq-name"/, Citation: /xref-cite|csl-entry/,
    "Citation with a page": /p\. 12|12/, "Author in the text": /Example/, "Block with a class": /<div class="mine"/, "Words with a class": /<span class="mine"/, HTML: /text-align: center/,
  };
  const front = "---\nbibliography: assets/refs.bib\n---\n\n";
  for (const { name, text, field } of entries) {
    if (field) continue;
    const { html, errors } = await build(`${front}${name.startsWith("To an") ? `${entry("Numbered equation")}\n\n` : ""}${text}\n`);
    assert.deepEqual(errors, [], name);
    assert.ok(expected[name], `${name}: say here what it makes`);
    assert.match(html.slice(html.indexOf("<main>")), expected[name], name);
  }
  assert.match((await build(`${entry("Macro")}\n\n$\\R$`)).html, /ℝ|double-struck/);
});

test("syntax: the fields of the front matter are valid, together", async () => {
  const fields = entries.filter(({ field }) => field);
  for (const { field, text } of fields) assert.ok(text.startsWith(`${field}:`), field);
  const { html, errors } = await build(`---\n${fields.map(({ text }) => text).join("\n")}\n---\n\nText.\n`);
  assert.deepEqual(errors, []);
  assert.match(html, /<html lang="de">[^]*A title with <math[^]*Ada Example[^]*Some paragraphs/);
});

test("syntax: the cursor goes to the start of what a block says", () => {
  const rest = Object.fromEntries(entries.filter(({ block }) => block).map(({ name, text }) => {
    const { cursor } = place("", 0, text);
    return [name, text.split("\n")[cursor.line].slice(cursor.ch)];
  }));
  for (const [name, text] of Object.entries({ Section: "Title of the section {#sec-name}", List: "one", "Numbered list": "first", Quotation: "Somebody's words.",
    "Code block": 'print("Hello")', "Two columns": "Left", Theorem: "The statement.", Figure: "The caption](assets/picture.png){#fig-name width=60%}",
    Table: "The caption", Definitions: "Term", HTML: "Some text</p>" })) assert.equal(rest[name], text, name);
});

test("syntax: a block goes after the paragraph of the cursor, with empty lines around it", () => {
  const insert = (source, line) => {
    const at = place(source, line, "::: new\nx\n:::");
    const lines = source.split("\n");
    const offset = lines.slice(0, at.line).join("\n").length + (at.line ? 1 : 0) + at.ch;
    const next = source.slice(0, offset) + at.text + source.slice(offset);
    assert.equal(next.split("\n")[at.cursor.line], "x", "the cursor is in the block");
    return next;
  };
  const N = "::: new\nx\n:::\n";
  assert.equal(insert("", 0), N);
  assert.equal(insert("one\ntwo\n\nthree", 0), `one\ntwo\n\n${N}\nthree`);
  assert.equal(insert("one", 0), `one\n\n${N}`);
  assert.equal(insert("one\n", 1), `one\n\n${N}`);
  assert.equal(insert("one\n\n", 2), `one\n\n${N}`);
  assert.equal(insert("one\n\n\nthree", 2), `one\n\n${N}\nthree`);
  assert.equal(insert("---\ntitle: A\n\nx: y\n---\n\nText", 1), `---\ntitle: A\n\nx: y\n---\n\n${N}\nText`, "not into the front matter");
  assert.equal(insert("---\ntitle: A\n---\nText", 0), `---\ntitle: A\n---\nText\n\n${N}`);
  assert.equal(insert("```\na\n\nb\n```\n\nText", 2), `\`\`\`\na\n\nb\n\`\`\`\n\n${N}\nText`, "not into a code block");
});
