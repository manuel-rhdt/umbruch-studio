const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const styles = require("../public/styles.js");
const { library, styleCss, settingsOf, htmlPage } = require("./library-helpers.js");

const settingsBlock = (yaml) => `/* @settings\n${yaml}\n*/\n`;
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

test("every style parses, says what it is, and every variable that it uses is set in it", () => {
  assert.deepEqual(library.styles.map(({ id }) => id), ["default", "letter", "article", "report", "book", "slides", "sheet", "blank"]);
  for (const { id, name, description, fields } of library.styles) {
    assert.ok(name && description && fields.includes(id === "letter" ? "subject" : "title"), id);
    const { errors } = styles.parseSettings(styleCss(id));
    assert.deepEqual(errors, [], id);
    const ids = new Set(settingsOf(id).map((setting) => setting.id));
    const css = withoutComments(styleCss(id));
    for (const [, used] of css.matchAll(/var\(--([\w-]+)/g)) assert.ok(ids.has(used) || css.includes(`--${used}: `), `${id}: --${used}`);
  }
});

test("setting types and their values, with the defaults of :root", () => {
  const style = `${settingsBlock(`name: S
id: s
settings:
  - { id: n, title: N, type: variable-number, min: 0, max: 10, format: pt }
  - { id: sl, title: Sl, type: variable-number-slider, min: 0, max: 1, step: 0.1 }
  - { id: sel, title: Sel, type: variable-select, options: [a, b] }
  - { id: col, title: Col, type: variable-color }
  - { id: txt, title: Txt, type: variable-text, quotes: true }
  - { id: tog, title: Tog, type: class-toggle }
  - { id: cls, title: Cls, type: class-select, allowEmpty: true, options: [{ label: X, value: x }] }
  - { id: opt, title: Opt, type: variable-color, optional: true }
  - { title: Head, type: heading, level: 2 }
  - { title: Note, description: Some text, type: info-text }`)}
:root { --n: 5pt; --sl: 0.5; --sel: b; --col: #ABC; --txt: "say \\"hi\\""; --tog: yes; --cls: x; }`;
  const { sections, errors } = styles.parseSettings(style);
  assert.deepEqual(errors, []);
  assert.equal(sections[0].settings.length, 10);
  assert.deepEqual(Object.fromEntries(sections[0].settings.filter(({ id }) => id).map((s) => [s.id, s.default])),
    { n: 5, sl: 0.5, sel: "b", col: "#aabbcc", txt: 'say "hi"', tog: true, cls: "x", opt: null });
  assert.deepEqual(styles.build(style).classes, ["tog", "x"]);
  assert.deepEqual(styles.build(style, ":root { --tog: no; --cls: none; }").classes, []);
});

test("a value is checked against its setting", () => {
  const byId = Object.fromEntries(settingsOf("default").map((setting) => [setting.id, setting]));
  for (const [id, value, expected] of [
    ["margin-top", 40, "40mm"],
    ["margin-top", "1.5 in", "1.5in"],
    ["margin-left", "wide", undefined],
    ["size", 999, "14pt"], // the maximum
    ["text-color", "red", undefined],
    ["align", "diagonal", undefined],
    ["page-numbers", "page-numbers-right", "page-numbers-right"],
  ]) assert.equal(styles.check(byId[id], value), expected, id);
});

test("a length is typed with any unit, and keeps the one it has", () => {
  const byId = Object.fromEntries(settingsOf("article").map((setting) => [setting.id, setting]));
  const typed = (id, text, before) => styles.typedLength(byId[id], text, before).value;
  for (const [text, before, expected] of [
    ["30", "20mm", "30mm"], ["1", "0.5in", "1in"], ["1", "calc(1mm + 1em)", "1mm"], ["0", "20mm", "0mm"],
    ["2.5cm", "20mm", "2.5cm"], ["2,5 CM", "", "2.5cm"], [" 1in ", "", "1in"], ["2em", "", "2em"], ["calc(10mm + 1em)", "", "calc(10mm + 1em)"],
    ["banana", "", undefined], ["25 mmm", "", undefined], ["25%", "", undefined], ["", "20mm", undefined], ["calc(10mm", "", undefined],
    ["calc(1mm) red)", "", undefined], ["1mm; color: red", "", undefined], ["-1mm", "", undefined], ["-1em", "", undefined],
    ["60mm", "", "60mm"], ["61mm", "", undefined], ["6cm", "", "6cm"], ["3in", "", undefined],
  ]) assert.equal(typed("margin-top", text, before), expected, text);
  assert.match(styles.typedLength(byId.size, "1in").error, /^From 8pt to 14pt$/);

  const step = (id, text, direction = 1) => styles.stepLength(byId[id], text, direction);
  assert.deepEqual([step("margin-top", "20mm"), step("margin-top", "2cm", -1), step("margin-top", "1in"), step("margin-top", "0")], ["21mm", "1.9cm", "1.05in", "1mm"]);
  assert.deepEqual([step("size", "11pt"), step("paragraph-spacing", "0.6em"), step("size", "14pt"), step("margin-top", "0mm", -1)], ["11.5pt", "0.65em", undefined, undefined]);
  assert.equal(step("margin-top", "calc(1mm + 1em)"), undefined);
});

test("broken settings are reported and the rest is kept", () => {
  const style =
    settingsBlock("name: A\nid: a\nsettings:\n  - { id: ok, title: Ok, type: variable-color }\n  - { id: bad, type: color-gradient }\n  - { id: ok, title: Twice, type: variable-color }") +
    settingsBlock("name: [unclosed") +
    settingsBlock("name: B\nid: b\nsettings:\n  - { id: n, title: N, type: variable-number }\n  - { id: m, title: M, type: variable-number, format: pt }") +
    ":root { --ok: #000000; --m: 1cm; }";
  const { sections, errors } = styles.parseSettings(style);
  assert.equal(errors.length, 5, errors.join("\n"));
  assert.match(errors[3], /"n": the style does not set --n in :root/);
  assert.match(errors[4], /"m": 1cm is not one of its values/);
  assert.deepEqual(sections.map((s) => s.settings.map((x) => x.id)), [["ok"], []]);
});

test("what a style says about itself can be missing or broken", () => {
  assert.deepEqual(styles.describe("/* @style\nname: A\nfields: [title, x]\n*/ p {}"), { name: "A", fields: ["title", "x"] });
  assert.deepEqual(styles.describe("/* @style\nname: [A\n*/ p {}"), {});
  assert.deepEqual(styles.describe("p {}"), {});
});

test("var() is filled in only inside @page rules", () => {
  const css = `@page { margin: var(--m) var(--x, 3mm); @bottom-center { color: var(--c); } }
p { margin: var(--m); }
@page named { margin: var(--m); }`;
  const out = styles.fillPageRules(css, { m: "1cm", c: "#123456" });
  assert.equal(
    out,
    `@page { margin: 1cm 3mm; @bottom-center { color: #123456; } }
p { margin: var(--m); }
@page named { margin: 1cm; }`,
  );
  const page = "@page { font-family: var(--h); }";
  assert.equal(styles.fillPageRules(page, { h: "var(--f)", f: "serif" }), "@page { font-family: serif; }", "a value from another setting");
  assert.equal(styles.fillPageRules(page, { h: "var(--h)" }), "@page { font-family: var(--h); }", "a circle ends");
});

test("the document follows the options", () => {
  const { css, html } = htmlPage("<p>x</p>\n", "default",
    { "margin-top": 30, "page-numbers": "page-numbers-right", font: '"TeX Gyre Heros", sans-serif', "link-underline": false }, "A & <B>");
  assert.match(css, /@page \{\n  size: A4;\n  margin: 30mm 25mm 25mm 25mm;/);
  assert.match(css, /--font: "TeX Gyre Heros", sans-serif;/);
  assert.match(css, /--heading-font: var\(--font\);/);
  assert.doesNotMatch(css, /@settings|@style|@import/);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>A &amp; &lt;B&gt;<\/title>/);
  assert.match(html, /<body class="page-numbers-right">\n<p>x<\/p>\n<\/body>/);
  assert.match(htmlPage("", "default").html, /<body class="page-numbers-center link-underline">/);
});

test("linked HTML uses the same style sheet and body classes as the PDF input", () => {
  const body = '<p>Text<span class="footnote">A note</span></p>\n';
  const values = { "page-numbers": "page-numbers-none", "margin-top": 30 };
  const linked = htmlPage(body, "default", values, "Chapter", "en", "Chapter & notes-document.css");
  const inline = htmlPage(body, "default", values, "Chapter");
  assert.match(linked.html, /<link rel="stylesheet" href="Chapter &amp; notes-document\.css">/);
  assert.doesNotMatch(linked.html, /<style>/);
  assert.match(linked.html, /<body class="page-numbers-none link-underline">/);
  assert.match(linked.css, /float: footnote/);
  assert.match(linked.css, /margin: 30mm 25mm 25mm 25mm/);
  assert.equal(inline.html.match(/<style>\n([\s\S]*?)<\/style>/)[1], linked.css);
});

test("exported HTML code blocks carry token markup and the linked stylesheet supplies their colors", () => {
  const markdown = require("../public/markdown.js");
  const source = '```js\nconst title = "Example"; // comment\n```';
  const { html, css } = htmlPage(markdown.render(source), "default", {}, "Example", "en", "document.css");
  assert.match(html, /<link rel="stylesheet" href="document\.css">/);
  assert.match(html, /<div class="codeblock language-js">/);
  assert.match(html, /<span class="syntax-keyword">const<\/span>/);
  assert.match(html, /<span class="syntax-string">&quot;Example&quot;<\/span>/);
  assert.match(html, /<span class="syntax-comment">\/\/ comment<\/span>/);
  assert.match(css, /\.syntax-keyword[^\n]*color: #[0-9a-f]{6}/);
  assert.match(css, /\.syntax-string[^\n]*color: #[0-9a-f]{6}/);
  assert.match(css, /\.syntax-comment[^\n]*color: #[0-9a-f]{6}/);
});

test("every font option of the default style ends with a generic family", () => {
  for (const setting of settingsOf("default").filter((x) => /font/.test(x.id))) {
    for (const { value } of setting.options) {
      if (value.startsWith("var(") || value === "inherit") continue;
      assert.match(value, /, (serif|sans-serif|monospace|math)$/, value);
    }
  }
});

test("options for the same thing have the same id in every style, so that they stay when it changes", () => {
  const settings = Object.fromEntries(library.styles.map(({ id }) => [id, Object.fromEntries(settingsOf(id).map((x) => [x.id, x]))]));
  const page = ["page-size", "margin-top", "margin-bottom", "margin-left", "margin-right", "page-numbers", "hyphenate", "indent", "numbered"];
  const text = ["font", "heading-font", "math-font", "code-font", "code-size", "code-background", "heading-color", "section-size", "subsection-size", "size", "line-height", "align", "paragraph-spacing", "text-color", "link-color"];
  for (const [id, own] of Object.entries(settings)) {
    const without = { letter: page, slides: page.filter((name) => !["page-numbers", "numbered"].includes(name)), sheet: ["indent", "numbered"], book: ["page-numbers"],
      blank: ["page-numbers", "hyphenate", "indent", "numbered", "align", "paragraph-spacing"] }[id] ?? [];
    for (const name of [...page, ...text].filter((option) => !without.includes(option))) assert.ok(own[name], `${id}: ${name}`);
    assert.ok(Object.keys(own).length <= 30, `${id} has ${Object.keys(own).length} options`);
  }
  for (const id of ["default", "article", "report"]) for (const name of ["title-size", "running-header", "contents"]) assert.ok(settings[id][name], `${id}: ${name}`);
  for (const own of Object.values(settings)) {
    for (const [name, setting] of Object.entries(own)) {
      for (const other of Object.values(settings).filter((o) => o[name])) {
        for (const key of ["type", "min", "max", "step", "format"]) assert.equal(setting[key], other[name][key], `${name}: ${key}`);
        assert.deepEqual(setting.options?.map((o) => o.value).sort(), other[name].options?.map((o) => o.value).sort(), name);
      }
    }
  }
});

test("every style has an up-to-date picture, and an example that chooses it", () => {
  const { sources, dir } = require("../scripts/style-previews.js");
  for (const { id, file } of library.styles) {
    assert.ok(fs.existsSync(path.join(dir, `${id}.png`)), id);
    const { customCss } = library.examples[id];
    assert.ok(customCss.startsWith(`@import "${file}";\n`), id);
    assert.equal(fs.existsSync(path.join(dir, `${id}-example.png`)), customCss.trim() !== `@import "${file}";`, id);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "sources.json"), "utf8")), sources(), "run node scripts/style-previews.js");
});

test("the list of the library names every file of the styles and the examples", () => {
  const { STYLE_FILES } = require("../public/style-library.js");
  const pub = path.join(__dirname, "../public");
  assert.deepEqual(fs.readdirSync(path.join(pub, "styles")).filter((name) => name.endsWith(".css")).sort(), STYLE_FILES.toSorted());
  for (const [id, { assets }] of Object.entries(library.examples)) {
    const files = fs.readdirSync(path.join(pub, "examples", id), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => path.relative(path.join(pub, "examples", id), path.join(entry.parentPath ?? entry.path, entry.name)));
    assert.deepEqual(files.sort(), ["custom.css", "main.md", ...Object.keys(assets)].sort(), id);
  }
});
