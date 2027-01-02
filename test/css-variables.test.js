// The options of a style as custom properties in the custom CSS (public/css-variables.js, public/styles.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { read, write } = require("../public/css-variables.js");
const styles = require("../public/styles.js");
const { library, styleCss, settingsOf, customCss, build } = require("./library-helpers.js");
const workspace = require("../public/workspace.js");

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

test("options: every value of every style comes back from the CSS that is written for it", () => {
  for (const { id } of library.styles) {
    const { sections } = styles.parseSettings(styleCss(id));
    for (const setting of settingsOf(id)) {
      const values = setting.options?.slice(0, 40).map(({ value }) => value) ?? { "class-toggle": [true, false], "variable-color": ["#12ab34"], "variable-text": ['a "b"'], "variable-length": ["1in", "calc(1mm + 1em)"] }[setting.type] ?? [setting.min, setting.max, 1.25];
      for (const value of values.filter((v) => v !== setting.default)) {
        const text = styles.writeCss("p {}", setting, value);
        assert.deepEqual(styles.readCss(sections, text).values, { [setting.id]: value }, `${id}: ${text}`);
        assert.equal(styles.writeCss(text, setting, setting.default), "p {}", "the default is not written");
      }
    }
  }
});

test("options: the custom CSS sets the variables, the classes and the page", () => {
  const { css, classes, errors } = styles.build(styleCss("article"), ":root { --numbered: no; --page-numbers: left; --margin-top: 1.5cm; --column-rule: maybe; }");
  assert.deepEqual(classes.sort(), ["hyphenate", "indent", "page-numbers-left"]);
  assert.match(css, /margin: 1\.5cm 20mm/);
  assert.deepEqual(errors, ["custom.css: --column-rule: maybe is not possible; it can be yes, no"]);
});

test("options: a value that is not one of the option is kept as text", () => {
  const { sections } = styles.parseSettings(styleCss("article"));
  const { values, texts } = styles.readCss(sections, ':root { --size: 1.2cm; --font: "Mine"; --margin-top: 0; --page-numbers: LEFT }');
  assert.deepEqual(values, { size: "1.2cm", "margin-top": "0", "page-numbers": "page-numbers-left" });
  assert.equal(texts.font, '"Mine"');
});

test("options: all of them are reset, and the rest of the custom CSS stays", () => {
  const { sections } = styles.parseSettings(styleCss("article"));
  const css = customCss("article", { size: 9, numbered: false }, "\n:root { --mine: 1; }\np {}\n");
  assert.match(css, /--size: 9pt;/);
  assert.equal(styles.resetCss(sections, css), '@import "article.css";\n\n:root { --mine: 1; }\np {}\n');
});

test("older documents get the @import of the style that was their template, and their options", async () => {
  const adopt = (doc) => workspace.adopt(doc, library.files);
  const doc = { source: "# A\n", templateId: "article", template: "p {}", templateHtml: "$body$", styleValues: { size: 12, numbered: false, columns: "2", nope: 1 }, customCss: ":root { --size: 9pt; }" };
  const next = adopt(doc);
  assert.deepEqual(next, { source: "# A\n", customCss: '@import "article.css";\n\n:root { --size: 9pt;\n  --numbered: no;\n}' });
  assert.equal(adopt(next).customCss, next.customCss);
  assert.match((await build("# A\n", next.customCss)).html, /<body class="page-numbers-center hyphenate indent">/);
  assert.equal(adopt({ templateId: "mine", customCss: "p {}" }).customCss, '@import "default.css";\n\np {}');
  assert.equal(adopt({ templateId: "book", customCss: '@import "x.css";' }).customCss, '@import "x.css";');
  assert.deepEqual(adopt({ source: "x" }), { source: "x" });
});

test("options: those of the style are apart from those that all styles share", () => {
  const own = (id) => styles.arrange(styles.parseSettings(styleCss(id)).sections).own.flatMap((s) => s.settings.map((x) => x.id));
  assert.deepEqual(own("default"), []);
  assert.deepEqual(own("article"), ["columns", "column-gap", "column-rule"]);
  assert.deepEqual(own("sheet"), ["solutions", "own-pages", "exercise-spacing"]);
  for (const { id } of library.styles) {
    const { sections } = styles.parseSettings(styleCss(id));
    const { own: mine, common } = styles.arrange(sections);
    const ids = (list) => list.flatMap((s) => s.settings.map((x) => x.id)).sort();
    assert.deepEqual(ids([...mine, ...common]), ids(sections), `${id}: every option is shown once`);
  }
});
