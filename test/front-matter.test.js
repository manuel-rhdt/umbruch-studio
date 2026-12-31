const test = require("node:test");
const assert = require("node:assert/strict");
const { check, locate, add } = require("../public/front-matter.js");
const markdown = require("../public/markdown.js");

const TEMPLATE = "$if(title)$<h1>$title$</h1>$for(author)$$author.name$$author.email$$endfor$$date$$endif$$for(to)$$to$$endfor$$body$";
const names = (list) => list.map(({ name }) => name);

test("the fields come from the template, with those that the document has", () => {
  const { fields, general, unused } = check("---\ndate: today\nlang: de\nto: []\n---\n", TEMPLATE);
  assert.deepEqual(fields, [
    { name: "title", set: false, needs: [] },
    { name: "author", set: false, needs: ["title"] },
    { name: "date", set: true, needs: ["title"] },
    { name: "to", set: false, needs: [] },
  ]);
  assert.deepEqual(general.filter(({ set }) => set), [{ name: "lang", set: true }]);
  assert.deepEqual(unused, []);
  assert.deepEqual(check("---\ntitle: T\ndate: x\n---\n", TEMPLATE).fields[2].needs, []);
});

test("fields that nothing uses are listed, with the name that was probably meant", () => {
  const { unused } = check("---\nTitle: T\nautor: A\nauthor: {name: A, orcid: 1, emial: x}\ntoc: true\ndraft: true\nbibliograpy: x\n---\n", TEMPLATE);
  assert.deepEqual(unused, [
    { name: "Title", meant: "title" },
    { name: "autor" }, // the document has an author
    { name: "author.orcid" },
    { name: "author.emial", meant: "author.email" },
    { name: "toc" },
    { name: "draft" },
    { name: "bibliograpy", meant: "bibliography" },
  ]);
});

test("front matter that is not valid YAML still shows its fields, and a broken template none", () => {
  const { fields, errors } = check("---\ntitle: Gauss: a note\ndate: x\n---\n", TEMPLATE);
  assert.deepEqual(names(fields.filter(({ set }) => set)), ["title", "date"]);
  assert.equal(errors.length, 1);
  assert.deepEqual(check("---\ntitle: T\nx: y\n---\n", "$if(x)$"), { fields: [], general: check("", "").general, unused: [], errors: [] });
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

test("what is added is valid, for every field of every template", () => {
  global.window ??= global;
  require("../public/example.js");
  require("../public/default-template.js");
  for (const name of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${name}.js`);
  for (const { id, html, example = global.window.HELIUM_EXAMPLE } of globalThis.HELIUM_TEMPLATES) {
    assert.deepEqual(check(example, html).unused, [], id);
    let source = "Text\n";
    const { fields, general } = check(source, html);
    const order = [...fields, ...general].map(({ name }) => name);
    for (const name of [...order].reverse()) source = add(source, name, { order, example }).source;
    const after = check(source, html);
    assert.deepEqual(after.errors, [], id);
    assert.ok([...after.fields, ...after.general].every(({ set }) => set), id);
    assert.deepEqual(names(locate(source)), order, id);
    assert.equal(markdown.splitFrontMatter(source).body.trim(), "Text");
  }
});
