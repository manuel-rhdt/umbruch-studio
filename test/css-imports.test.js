// The @import that chooses the style (public/css-imports.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { chosen, choose, complete, importsStyle, resolve } = require("../public/css-imports.js");
const { read, write } = require("../public/css-variables.js");
const { library, build, customCss } = require("./library-helpers.js");

const file = (text) => ({ contents: Buffer.from(text).toString("base64") });
const filesOf = (texts) => new Map(Object.entries(texts).map(([path, text]) => [path, file(text)]));
const withFiles = (css, texts) => resolve(css, { read: (path) => texts[path], builtIn: library.files });

test("imports: the style is the first rule, in any way that CSS writes it", () => {
  for (const css of ['@import "book.css";', "@import 'book.css';", "@import url(book.css);", '@import url("book.css");', '@IMPORT "book.css"', '/* mine */\n@charset "utf-8";\n@import\n"book.css" ;\np {}', '@import "https://e.org/x.css"; @import "book.css";']) {
    assert.equal(chosen(css), "book.css", css);
  }
  for (const css of ["", "p {}", '/* @import "book.css"; */', 'p {} @import "book.css";', 'p::before { content: "@import \\"book.css\\";" }', '@import "https://e.org/x.css";']) {
    assert.equal(importsStyle(css), false, css);
    assert.equal(chosen(css), "default.css", css);
  }
});

test("imports: another style changes only the rule", () => {
  assert.equal(choose("", "book.css"), '@import "book.css";\n');
  assert.equal(choose("p {}\n", "book.css"), '@import "book.css";\n\np {}\n');
  assert.equal(choose("/* a */\n@import url(article.css);\n\np {}\n", "book.css"), '/* a */\n@import "book.css";\n\np {}\n');
  assert.equal(complete("p {}"), '@import "default.css";\n\np {}');
  assert.equal(complete('@import "x.css";'), '@import "x.css";');
});

test("imports: an option is written below the rule, so that the style sheet stays valid", () => {
  const css = write('@import "book.css";\n\np {}\n', "size", "12pt");
  assert.equal(css, '@import "book.css";\n\n:root {\n  --size: 12pt;\n}\n\np {}\n');
  assert.equal(chosen(css), "book.css");
  assert.deepEqual(read(css), { size: "12pt" });
  assert.equal(write(css, "size", null), '@import "book.css";\n\np {}\n');
});

test("imports: a style of the document can go on from another one", () => {
  const { style, own, files, errors } = withFiles('@import "thesis.css";\np { color: red }', { "thesis.css": '@import "book.css";\nh2 { color: blue }' });
  assert.deepEqual(errors, []);
  assert.equal(own.trim(), "p { color: red }");
  const at = ["main", "h2 { color: blue }"].map((text) => style.indexOf(text));
  assert.ok(at[0] >= 0 && at[0] < at[1], "the imported rules come first");
  assert.deepEqual(files.map(({ path, builtIn }) => [path, builtIn]), [["thesis.css", false], ["book.css", true], ["blocks.css", true]]);
  const mine = withFiles('@import "book.css";', { "book.css": "p {}" });
  assert.deepEqual(mine.files, [{ path: "book.css", css: "p {}", builtIn: false }], "a file of the document comes before a style of the Studio");
});

test("imports: names are relative to the file, and so are the addresses in it", () => {
  const { style, errors, files } = withFiles('@import "assets/styles/a.css";', {
    "assets/styles/a.css": "@import '../b.css' print; /* url(no.png) */ p { background: url(../i%20j.png) url('data:x') url(https://e.org/x.png) url(#g) }",
    "assets/b.css": "@media screen { b { background: url(\"k.png\") } }",
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(files.map(({ path }) => path), ["assets/styles/a.css", "assets/b.css"]);
  assert.match(style, /^@media print \{\n@media screen \{ b \{ background: url\("assets\/k\.png"\) \} \}\n\}/);
  assert.match(style, /\/\* url\(no\.png\) \*\/ p \{ background: url\(assets\/i%20j\.png\) url\('data:x'\) url\(https:\/\/e\.org\/x\.png\) url\(#g\) \}/);
});

test("imports: what does not work is said, and the rest is kept", () => {
  const errors = (css, texts = {}) => withFiles(css, texts).errors;
  assert.deepEqual(errors('@import "bok.css";'), ['custom.css: @import "bok.css": there is no such file, nor a style with this name']);
  assert.deepEqual(errors('@import "assets/x.css";'), ['custom.css: @import "assets/x.css": there is no such file']);
  assert.deepEqual(errors('@import "../x.css";'), ['custom.css: @import "../x.css": there is no such file']);
  assert.deepEqual(errors('@import "a.css";', { "a.css": '@import "b.css";', "b.css": '@import "a.css"; p {}' }), ['b.css: @import "a.css": the file imports itself']);
  assert.equal(errors('@import "a.css" layer(x);', { "a.css": "" }).length, 1);
});

test("imports: a document without the rule has the default style", async () => {
  const css = async (custom) => (await build("x\n", custom)).css;
  assert.equal(await css(""), await css('@import "default.css";'));
  assert.notEqual(await css(""), await css('@import "blank.css";'));
});

test("imports: a field that no style knows is hidden until a rule shows it", async () => {
  const unused = async (custom) => {
    const { style } = await build("---\nversion: 3\n---\nx\n", custom);
    return require("../public/front-matter.js").check("---\nversion: 3\n---\nx\n", style).unused;
  };
  assert.deepEqual(await unused(customCss("article")), [{ name: "version" }]);
  assert.deepEqual(await unused(`${customCss("article")}.field-version { display: block; }`), []);
});

test("imports: the styles can use images of the document", async () => {
  const files = filesOf({
    "assets/a b.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
    "thesis.css": "body { background: url('assets/a%20b.svg'); } p { background: url(https://e.org/x.png) }",
  });
  const custom = '@import "thesis.css";\np { background: url(assets/gone.png); }';
  const inline = await build("![b](assets/nope.png)\n", custom, { files });
  assert.match(inline.css, /url\('data:image\/svg\+xml;base64,/);
  assert.match(inline.css, /https:\/\/e\.org\/x\.png/);
  assert.deepEqual(inline.errors, ["image: assets/nope.png not found", "custom.css: assets/gone.png not found"]);
  assert.deepEqual(inline.references, [
    { path: "assets/nope.png", kind: "image", found: false },
    { path: "assets/a b.svg", kind: "custom.css", found: true },
    { path: "assets/gone.png", kind: "custom.css", found: false },
  ]);
  const linked = await build("x\n", custom, { files }, { linkFiles: true });
  assert.match(linked.css, /url\('assets\/a%20b\.svg'\)/);
});
