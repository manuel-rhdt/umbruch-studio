// The options of a template as custom properties in the custom CSS (public/css-variables.js, public/styles.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { read, write } = require("../public/css-variables.js");
const styles = require("../public/styles.js");
const pipeline = require("../public/pipeline.js");

globalThis.window ??= globalThis;
require("../public/default-template.js");
for (const id of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${id}.js`);
const template = (id) => globalThis.HELIUM_TEMPLATES.find((t) => t.id === id);

test("css variables: reads what :root sets, and nothing else", () => {
  assert.deepEqual(read(`/* :root { --a: 1; } */
@import "x;y";
h1::before { content: "} :root { --b: 2 }"; }
@media print { :root { --c: 3; } }
:root /* x */ { --size: 12pt; /* --size: 14pt; */ --font: "A; B", serif; color: red;
  --img: url(data:image/png;base64,AA//==); --last: calc(1px + (2px)) }
:root { --size : 11pt }
:root.x, p { --d: 4; }`), { size: "11pt", font: '"A; B", serif', img: "url(data:image/png;base64,AA//==)", last: "calc(1px + (2px))" });
  assert.deepEqual(read(":root { --a: 1; --b: 2"), { a: "1", b: "2" }, "not closed yet");
  for (const css of ["", "}", "{", ":root{", ":root{--a", "/*", '"', "url(", ":root{--a:(;--b:2}", "\\"]) assert.doesNotThrow(() => write(css, "x", "1"), css);
});

test("css variables: a line is added, changed and removed, and the rest stays as it is", () => {
  const own = "h2 { color: red; }\n";
  const one = write(own, "size", "12pt");
  assert.equal(one, `:root {\n  --size: 12pt;\n}\n\n${own}`);
  const two = write(one, "numbered", "no");
  assert.equal(two, `:root {\n  --size: 12pt;\n  --numbered: no;\n}\n\n${own}`);
  assert.equal(write(two, "size", "9pt"), two.replace("12pt", "9pt"));
  assert.equal(write(two, "numbered", null), one);
  assert.equal(write(one, "size", null), own);
  assert.equal(write(write("", "a", "1"), "a", null), "");
  assert.equal(write(":root { --a: 1 }", "b", "2"), ":root { --a: 1;\n  --b: 2;\n}");
  assert.equal(write(":root { --a: 1; --b: 2; }", "a", null), ":root {  --b: 2; }");
  assert.equal(write("/* mine */\n:root {\n  --a: 1; /* why */\n  --b: 2;\n}\n", "b", null), "/* mine */\n:root {\n  --a: 1; /* why */\n}\n");
  assert.equal(write("/* mine */\n:root {\n  --a: 1;\n}\nx {}\n", "a", null), "/* mine */\nx {}\n");
  assert.deepEqual(read(write(":root{--a:1}:root{--a:2}", "a", "3")), { a: "3" });
  assert.deepEqual(read(write(":root{--a:1;--c:1}:root{--a:2}", "a", null)), { c: "1" }, "every one is removed");
});

test("options: every value of every template comes back from the CSS that is written for it", () => {
  for (const { id, css } of globalThis.HELIUM_TEMPLATES) {
    const { sections } = styles.parseTemplate(css);
    for (const setting of sections.flatMap((section) => section.settings).filter((s) => s.id)) {
      const values = setting.options?.slice(0, 40).map(({ value }) => value) ?? { "class-toggle": [true, false], "variable-color": ["#12ab34"], "variable-text": ['a "b"'] }[setting.type] ?? [setting.min, setting.max, 1.25];
      for (const value of values.filter((v) => v !== setting.default)) {
        const text = styles.writeCss("p {}", setting, value);
        assert.deepEqual(styles.readCss(sections, text).values, { [setting.id]: value }, `${id}: ${text}`);
        assert.equal(styles.writeCss(text, setting, setting.default), "p {}", "the default is not written");
      }
    }
  }
});

test("options: the custom CSS sets the variables, the classes and the page", () => {
  const { css, classes, errors } = styles.build(template("article").css, {}, ":root { --numbered: no; --page-numbers: left; --margin-top: 1.5cm; --column-rule: maybe; }");
  assert.deepEqual(classes.sort(), ["hyphenate", "indent", "page-numbers-left"]);
  assert.match(css, /margin: 1\.5cm 20mm/);
  assert.deepEqual(errors, ["custom.css: --column-rule: maybe is not possible; it can be yes, no"]);
});

test("options: a value that is not one of the option is kept as text", () => {
  const { sections } = styles.parseTemplate(template("article").css);
  const { values, texts } = styles.readCss(sections, ':root { --size: 1.2cm; --font: "Mine"; --margin-top: 0; --page-numbers: LEFT }');
  assert.deepEqual(values, { "margin-top": 0, "page-numbers": "page-numbers-left" });
  assert.deepEqual([texts.size, texts.font], ["1.2cm", '"Mine"']);
});

test("options: the values of older documents move into the custom CSS", async () => {
  const { css, html } = template("article");
  const doc = { template: css, styleValues: { size: 12, numbered: false, columns: "2", nope: 1 }, customCss: ":root { --size: 9pt; }" };
  const next = styles.adoptValues(doc);
  assert.equal(next.customCss, ":root { --size: 9pt;\n  --numbered: no;\n}");
  assert.ok(!("styleValues" in next));
  assert.equal(styles.adoptValues(next), next);
  const build = (input) => pipeline.build({ source: "# A\n", name: "n", template: css, templateHtml: html, ...input });
  assert.match((await build({ styleValues: { numbered: false } })).html, /<body class="page-numbers-center hyphenate indent">/);
  assert.match((await build({ customCss: ":root { --numbered: no; }" })).html, /<body class="page-numbers-center hyphenate indent">/);
  assert.match((await build({ customCss: ":root { --numbered: false; }" })).errors[0], /--numbered: false is not possible/);
});

test("options: those of the template are apart from those that all templates share", () => {
  const own = (id) => styles.arrange(styles.parseTemplate(template(id).css).sections).own.flatMap((s) => s.settings.map((x) => x.id));
  assert.deepEqual(own("default"), []);
  assert.deepEqual(own("article"), ["columns", "column-gap", "column-rule"]);
  assert.deepEqual(own("sheet"), ["solutions", "own-pages", "exercise-spacing"]);
  for (const { id, css } of globalThis.HELIUM_TEMPLATES) {
    const { sections } = styles.parseTemplate(css);
    const { own: mine, common } = styles.arrange(sections);
    const ids = (list) => list.flatMap((s) => s.settings.map((x) => x.id)).sort();
    assert.deepEqual(ids([...mine, ...common]), ids(sections), `${id}: every option is shown once`);
  }
});
