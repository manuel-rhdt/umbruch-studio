const test = require("node:test");
const assert = require("node:assert/strict");
const styles = require("../public/styles.js");
require("../public/default-template.js");
const TEMPLATE = globalThis.HELIUM_DEFAULT_TEMPLATE;

const settingsBlock = (yaml) => `/* @settings\n${yaml}\n*/\n`;

test("the default template parses without errors", () => {
  const { sections, errors } = styles.parseTemplate(TEMPLATE);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    sections.map((s) => s.name),
    ["Page", "Text", "Headings", "Code"],
  );
  const ids = sections.flatMap((s) => s.settings.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("every variable the default template uses is a setting", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const ids = new Set(sections.flatMap((s) => s.settings.map((x) => x.id)));
  const css = TEMPLATE.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, name] of css.matchAll(/var\(--([\w-]+)/g)) assert.ok(ids.has(name) || css.includes(`--${name}: `), name);
});

test("setting types and their values", () => {
  const template = settingsBlock(`name: S
id: s
settings:
  - { id: n, title: N, type: variable-number, default: 5, min: 0, max: 10, format: pt }
  - { id: sl, title: Sl, type: variable-number-slider, default: 0.5, min: 0, max: 1, step: 0.1 }
  - { id: sel, title: Sel, type: variable-select, default: b, options: [a, b] }
  - { id: col, title: Col, type: variable-color, default: "#AABBCC" }
  - { id: txt, title: Txt, type: variable-text, default: 'say "hi"', quotes: true }
  - { id: tog, title: Tog, type: class-toggle, default: true }
  - { id: cls, title: Cls, type: class-select, default: x, allowEmpty: true, options: [{ label: X, value: x }] }
  - { title: Head, type: heading, level: 2 }
  - { title: Note, description: Some text, type: info-text }`);
  const { sections, errors } = styles.parseTemplate(template);
  assert.deepEqual(errors, []);
  assert.equal(sections[0].settings.length, 9);
  assert.deepEqual(styles.defaults(sections), { n: 5, sl: 0.5, sel: "b", col: "#aabbcc", txt: 'say "hi"', tog: true, cls: "x" });

  const { css, classes } = styles.build(template, { n: 7, tog: false, cls: "" });
  assert.match(css, /--n: 7pt;/);
  assert.match(css, /--sl: 0.5;/);
  assert.match(css, /--sel: b;/);
  assert.match(css, /--col: #aabbcc;/);
  assert.match(css, /--txt: "say \\"hi\\"";/);
  assert.doesNotMatch(css, /--tog|--cls/);
  assert.deepEqual(classes, []);
  assert.deepEqual(styles.build(template, {}).classes, ["tog", "x"]);
});

test("saved values are checked against the settings", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const values = styles.resolve(sections, {
    "margin-top": 40,
    "margin-left": "wide",
    "size": 999,
    "text-color": "red",
    "align": "diagonal",
    "page-numbers": "page-numbers-right",
    unknown: 1,
  });
  const defaults = styles.defaults(sections);
  assert.equal(values["margin-top"], 40);
  assert.equal(values["margin-left"], defaults["margin-left"]);
  assert.equal(values["size"], 14, "clamped to the maximum");
  assert.equal(values["text-color"], defaults["text-color"]);
  assert.equal(values["align"], defaults["align"]);
  assert.equal(values["page-numbers"], "page-numbers-right");
  assert.equal(values.unknown, undefined);
  assert.deepEqual(styles.resolve(sections, null), defaults);
});

test("broken settings are reported and the rest is kept", () => {
  const template =
    settingsBlock("name: A\nid: a\nsettings:\n  - { id: ok, title: Ok, type: variable-color, default: '#000000' }\n  - { id: bad, type: color-gradient }\n  - { id: ok, title: Twice, type: class-toggle }") +
    settingsBlock("name: [unclosed") +
    settingsBlock("name: B\nid: b\nsettings:\n  - { id: n, title: N, type: variable-number }");
  const { sections, errors } = styles.parseTemplate(template);
  assert.equal(errors.length, 4, errors.join("\n"));
  assert.deepEqual(sections.map((s) => s.settings.map((x) => x.id)), [["ok"], []]);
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

test("the default template reflects the settings", () => {
  const { css, classes } = styles.build(TEMPLATE, {
    "margin-top": 30,
    "page-numbers": "page-numbers-right",
    "font": '"TeX Gyre Heros", sans-serif',
    "link-underline": false,
  });
  assert.match(css, /@page \{\n  size: A4;\n  margin: 30mm 25mm 25mm 25mm;/);
  assert.match(css, /--font: "TeX Gyre Heros", sans-serif;/);
  assert.match(css, /--heading-font: var\(--font\);/);
  assert.deepEqual(classes, ["page-numbers-right"]);
});

test("document wraps the body, sets the classes and escapes the title", () => {
  const html = styles.buildDocument("<p>x</p>\n", TEMPLATE, {}, "A & <B>");
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>A &amp; &lt;B&gt;<\/title>/);
  assert.match(html, /<body class="page-numbers-center link-underline">\n<p>x<\/p>\n<\/body>/);
});

test("linked HTML uses the same resolved stylesheet and body classes as the PDF input", () => {
  const body = '<p>Text<span class="footnote">A note</span></p>\n';
  const values = { "page-numbers": "page-numbers-none", "margin-top": 30 };
  const file = 'Chapter & notes-document.css';
  const linked = styles.documentParts(body, TEMPLATE, values, "Chapter", "en", file);
  const inline = styles.buildDocument(body, TEMPLATE, values, "Chapter", "en");
  assert.match(linked.html, /<link rel="stylesheet" href="Chapter &amp; notes-document\.css">/);
  assert.doesNotMatch(linked.html, /<style>/);
  assert.match(linked.html, /<body class="page-numbers-none link-underline">/);
  assert.match(linked.css, /float: footnote/);
  assert.match(linked.css, /margin: 30mm 25mm 25mm 25mm/);
  assert.equal(inline.match(/<style>\n([\s\S]*?)<\/style>/)[1], linked.css);
});

test("exported HTML code blocks carry token markup and the linked stylesheet supplies their colors", () => {
  const markdown = require("../public/markdown.js");
  const source = '```js\nconst title = "Example"; // comment\n```';
  const { html, css } = styles.documentParts(markdown.render(source), TEMPLATE, {}, "Example", "en", "document.css");
  assert.match(html, /<link rel="stylesheet" href="document\.css">/);
  assert.match(html, /<div class="codeblock language-js">/);
  assert.match(html, /<span class="syntax-keyword">const<\/span>/);
  assert.match(html, /<span class="syntax-string">&quot;Example&quot;<\/span>/);
  assert.match(html, /<span class="syntax-comment">\/\/ comment<\/span>/);
  assert.match(css, /\.syntax-keyword[^\n]*color: #[0-9a-f]{6}/);
  assert.match(css, /\.syntax-string[^\n]*color: #[0-9a-f]{6}/);
  assert.match(css, /\.syntax-comment[^\n]*color: #[0-9a-f]{6}/);
});

test("every font option of the default template ends with a generic family", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const fonts = sections.flatMap((s) => s.settings).filter((x) => /font/.test(x.id));
  for (const setting of fonts) {
    for (const { value } of setting.options) {
      if (value.startsWith("var(") || value === "inherit") continue;
      assert.match(value, /, (serif|sans-serif|monospace)$/, value);
    }
  }
});

test("every template parses, and every variable it uses is one of its settings or set in it", () => {
  for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${file}.js`);
  const templates = globalThis.HELIUM_TEMPLATES;
  assert.deepEqual(templates.map((t) => t.id), ["default", "letter", "article", "report", "book", "slides", "sheet", "blank"]);
  for (const template of templates) {
    const { sections, errors } = styles.parseTemplate(template.css);
    assert.deepEqual(errors, [], template.id);
    const ids = new Set(sections.flatMap((s) => s.settings.map((x) => x.id)));
    const css = template.css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, name] of css.matchAll(/var\(--([\w-]+)/g)) assert.ok(ids.has(name) || css.includes(`--${name}: `), `${template.id}: --${name}`);
  }
});

const group = (extra, settings = "") =>
  settingsBlock(`name: G\nid: g\nuse: text-style\n${extra}${settings ? `\nsettings:\n${settings}` : ""}`);

test("a style group expands to the settings of its prefix, with the defaults of the block", () => {
  const { sections, errors } = styles.parseTemplate(group("selector: blockquote\nprefix: q\nonly: [font, size, color]\ndefaults: { size: 12 }"));
  assert.deepEqual(errors, []);
  assert.deepEqual(sections[0].settings.map((x) => x.id), ["q-font", "q-size", "q-color"]);
  const [font, size, color] = sections[0].settings;
  assert.equal(font.default, "inherit");
  assert.ok(font.options.some((o) => o.group === "Google Fonts"));
  assert.equal(size.default, 12);
  assert.equal(color.default, null);
  assert.equal(styles.check(color, null), null);
  assert.equal(styles.check({ ...size, optional: false }, null), undefined);
});

test("a style group writes a rule with the settings that have a value, and nothing for the rest", () => {
  const template = group("selector: p.x\ndefaults: { size: 11, weight: bold }", "  - { id: own, title: Own, type: variable-text }");
  assert.equal(styles.build(template, {}).css.match(/p\.x \{[^}]*\}/)[0], "p.x {\n  font-size: 11pt;\n  font-weight: bold;\n}");
  const css = styles.build(template, { "g-size": null, "g-weight": "inherit", "g-color": "#ff0000", "g-word-spacing": 0.25, "g-hyphens": "auto" }).css;
  assert.match(css, /p\.x \{\n  color: #ff0000;\n  word-spacing: 0.25em;\n  hyphens: auto;\n\}/);
  assert.ok(!/--g-size|--g-weight/.test(css));
  assert.equal(styles.build(group("selector: p.x"), {}).css.includes("p.x"), false, "no rule without a value");
});

test("a style group reports what is wrong with it", () => {
  for (const [extra, message] of [
    ["", /needs a selector/],
    ["selector: 'a { color: red'", /not a selector/],
    ["selector: p\nonly: [fontt]", /no setting "fontt"/],
  ]) {
    const { errors } = styles.parseTemplate(group(extra));
    assert.equal(errors.length, 1, extra);
    assert.match(errors[0], message);
  }
  assert.match(styles.parseTemplate(settingsBlock("name: X\nid: x\nuse: nope\nselector: p")).errors[0], /unknown group "nope"/);
});

test("a style group can size in em, which follows the size of its parent", () => {
  const { sections, errors } = styles.parseTemplate(group("selector: .n\nonly: [size, space-before, indent]\nunits: { size: em, space-before: em }\ndefaults: { size: 0.9, space-before: 0.5 }"));
  assert.deepEqual(errors, []);
  const [size, before, indent] = sections[0].settings;
  assert.deepEqual([size.format, size.min, size.max, size.default], ["em", 0.3, 5, 0.9]);
  assert.equal(before.format, "em");
  assert.equal(indent.format, "em", "keys without a choice keep their unit");
  assert.match(styles.build(group("selector: .n\nonly: [size]\nunits: { size: em }\ndefaults: { size: 0.9 }"), {}).css, /\.n \{\n  font-size: 0.9em;\n\}/);
  assert.equal(styles.parseTemplate(group("selector: .n\nonly: [size]")).sections[0].settings[0].format, "pt");
  assert.match(styles.parseTemplate(group("selector: .n\nunits: { size: cm }")).errors[0], /pt or em, not cm/);
  assert.match(styles.parseTemplate(group("selector: .n\nunits: { color: em }")).errors[0], /no choice of unit/);
});

test("options for the same thing have the same id in every template, so that they stay when it changes", () => {
  const settings = Object.fromEntries(globalThis.HELIUM_TEMPLATES.map(({ id, css }) =>
    [id, Object.fromEntries(styles.parseTemplate(css).sections.flatMap((s) => s.settings).map((x) => [x.id, x]))]));
  const page = ["page-size", "margin-top", "margin-bottom", "margin-left", "margin-right", "page-numbers", "hyphenate", "indent", "numbered"];
  const text = ["font", "size", "line-height", "align", "paragraph-spacing", "text-color", "link-color"];
  for (const [id, own] of Object.entries(settings)) {
    const without = { letter: page, slides: page.filter((name) => !["page-numbers", "numbered"].includes(name)), sheet: ["indent", "numbered"], book: ["page-numbers"],
      blank: ["page-numbers", "hyphenate", "indent", "numbered", "align", "paragraph-spacing"] }[id] ?? [];
    for (const name of [...page, ...text].filter((option) => !without.includes(option))) assert.ok(own[name], `${id}: ${name}`);
    assert.ok(Object.keys(own).length <= 25, `${id} has ${Object.keys(own).length} options`);
  }
  for (const own of Object.values(settings)) {
    for (const [name, setting] of Object.entries(own)) {
      for (const other of Object.values(settings).filter((o) => o[name])) {
        for (const key of ["type", "min", "max", "step", "format"]) assert.equal(setting[key], other[name][key], `${name}: ${key}`);
        assert.deepEqual(setting.options?.map((o) => o.value).sort(), other[name].options?.map((o) => o.value).sort(), name);
      }
    }
  }
});

test("every template has a description and an up-to-date picture", () => {
  const { sources, dir } = require("../scripts/template-previews.js");
  const fs = require("node:fs");
  const path = require("node:path");
  for (const { id, description, exampleCss } of globalThis.HELIUM_TEMPLATES) {
    assert.ok(description, id);
    assert.ok(fs.existsSync(path.join(dir, `${id}.png`)), id);
    assert.equal(fs.existsSync(path.join(dir, `${id}-example.png`)), Boolean(exampleCss), id);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "sources.json"), "utf8")), sources(), "run node scripts/template-previews.js");
});
