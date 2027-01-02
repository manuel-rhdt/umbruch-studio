const test = require("node:test");
const assert = require("node:assert/strict");
const { check, locate, add } = require("../public/front-matter.js");
const markdown = require("../public/markdown.js");

const { library, customCss, build } = require("./library-helpers.js");

const STYLE = { fields: ["title", "author", "date", "to"], css: "/* .field-draft {} */ .field-edition-x {} .field-version { display: block }" };
const names = (list) => list.map(({ name }) => name);

test("the fields come from the style, with those that the document has", () => {
  const { fields, general, unused } = check("---\ndate: today\nlang: de\nto: []\n---\n", STYLE);
  assert.deepEqual(fields, [
    { name: "title", set: false },
    { name: "author", set: false },
    { name: "date", set: true },
    { name: "to", set: false },
  ]);
  assert.deepEqual(general.filter(({ set }) => set), [{ name: "lang", set: true }]);
  assert.deepEqual(unused, []);
  assert.ok(check("").fields.some(({ name }) => name === "subtitle"), "a style without a list shows them all");
});

test("fields that nothing uses are listed, with the name that was probably meant", () => {
  const { unused } = check("---\nTitle: T\nautor: A\nauthor: {name: A, orcid: 1, emial: x}\nversion: 2\nedition: 3\ndraft: true\nbibliograpy: x\n---\n", STYLE);
  assert.deepEqual(unused, [
    { name: "Title", meant: "title" },
    { name: "autor" }, // the document has an author
    { name: "author.orcid" },
    { name: "author.emial", meant: "author.email" },
    { name: "edition" }, // version has a rule in the CSS
    { name: "draft" }, // only in a comment
    { name: "bibliograpy", meant: "bibliography" },
  ]);
});

test("front matter that is not valid YAML still shows its fields", () => {
  const { fields, errors } = check("---\ntitle: Gauss: a note\ndate: x\n---\n", STYLE);
  assert.deepEqual(names(fields.filter(({ set }) => set)), ["title", "date"]);
  assert.equal(errors.length, 1);
});

test("a field is found in the text with its lines", () => {
  const source = "\n---\ntitle: T\nabstract: |\n  One\n  key: no field\n\n# comment\nlang: de\n---\ntext: x\n";
  assert.deepEqual(locate(source), [
    { name: "title", line: 2, text: "title: T" },
    { name: "abstract", line: 3, text: "abstract: |\n  One\n  key: no field\n\n# comment" },
    { name: "lang", line: 8, text: "lang: de" },
  ]);
  assert.deepEqual(locate("Text\n"), []);
});

test("a field is added at its place, with the value of the example", () => {
  const order = ["title", "author", "date"];
  const example = "---\nauthor:\n  - name: Ada\ndate: May\n---\n";
  const source = "---\ntitle: T\nlang: de\n---\n\nText\n";
  assert.deepEqual(add(source, "author", { order, example }), { source: "---\ntitle: T\nauthor:\n  - name: Ada\nlang: de\n---\n\nText\n", line: 3, ch: 13 });
  assert.equal(add(source, "version", { order }).source, "---\ntitle: T\nlang: de\nversion: Text\n---\n\nText\n");
  assert.equal(add("Text\n", "title", { order }).source, "---\ntitle: Title\n---\n\nText\n");
  assert.equal(add("", "csl", { sample: "csl: assets/x.csl" }).source, "---\ncsl: assets/x.csl\n---\n\n");
});

test("what is added is valid, for every field of every style", async () => {
  for (const { id } of library.styles) {
    const { source: example } = library.examples[id];
    const { style } = await build(example, customCss(id));
    assert.deepEqual(check(example, style).unused, [], id);
    let source = "Text\n";
    const { fields, general } = check(source, style);
    const order = [...fields, ...general].map(({ name }) => name);
    for (const name of [...order].reverse()) source = add(source, name, { order, example }).source;
    const after = check(source, style);
    assert.deepEqual(after.errors, [], id);
    assert.ok([...after.fields, ...after.general].every(({ set }) => set), id);
    assert.deepEqual(names(locate(source)), order, id);
    assert.equal(markdown.splitFrontMatter(source).body.trim(), "Text");
  }
});
