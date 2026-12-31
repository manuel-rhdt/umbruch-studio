const test = require("node:test");
const assert = require("node:assert/strict");
const { render, variables, TemplateError } = require("../public/template.js");

test("variables, dotted paths and braces", () => {
  assert.equal(render("a $x$ ${y} $m.k$", { x: "1", y: 2, m: { k: "<b>" } }), "a 1 2 <b>");
  assert.equal(render("[$nope$]", {}), "[]");
});

test("dollar escape and comments", () => {
  assert.equal(render("cost $$5", {}), "cost $5");
  assert.equal(render("a$-- hidden\nb", {}), "a\nb");
  assert.equal(render("  $-- whole line\nb", {}), "b");
});

test("if, elseif, else", () => {
  const t = "$if(a)$A$elseif(b)$B$else$C$endif$";
  assert.equal(render(t, { a: "x" }), "A");
  assert.equal(render(t, { b: "x" }), "B");
  assert.equal(render(t, {}), "C");
  assert.equal(render(t, { a: [], b: false }), "C");
});

test("for with separator, lists, single values and maps", () => {
  assert.equal(render("$for(a)$$a$$sep$, $endfor$", { a: ["x", "y", "z"] }), "x, y, z");
  assert.equal(render("$for(a)$$a$$endfor$", { a: "one" }), "one");
  assert.equal(render("$for(p)$$p.n$/$it.n$;$endfor$", { p: [{ n: 1 }, { n: 2 }] }), "1/1;2/2;");
  assert.equal(render("$for(a)$x$endfor$", {}), "");
});

test("control directives alone on a line take the line", () => {
  const t = "<div>\n$if(a)$\n  <p>$a$</p>\n$endif$\n</div>\n";
  assert.equal(render(t, { a: "hi" }), "<div>\n  <p>hi</p>\n</div>\n");
  assert.equal(render(t, {}), "<div>\n</div>\n");
});

test("inside a loop over a part of a map, its path is the item", () => {
  assert.equal(render("$for(m.a)$$m.a$$sep$, $endfor$ $m.b$", { m: { a: ["x", "y"], b: "z" } }), "x, y z");
});

test("the variables of a template, with the parts of maps and what they depend on", () => {
  const found = variables("$if(title)$$title$$for(author)$$author.name$$it.email$$endfor$$if(date)$$date$$endif$$endif$$for(from.address)$$from.address$$endfor$$body$");
  assert.deepEqual(found, [
    { name: "title", keys: [], needs: [] },
    { name: "author", keys: ["name", "email"], needs: ["title"] },
    { name: "date", keys: [], needs: ["title"] },
    { name: "from", keys: ["address"], needs: [] },
    { name: "body", keys: [], needs: [] },
  ]);
  assert.deepEqual(variables("$if(a)$$x$$endif$$x$").find(({ name }) => name === "x").needs, []);
});

test("errors name the line", () => {
  assert.throws(() => render("a\n$if(x)$\nb", {}, { name: "t.html" }), (e) => e instanceof TemplateError && /t\.html, line 2: `if` is never closed/.test(e.message));
  assert.throws(() => render("$endif$", {}), /line 1: `endif` without/);
  assert.throws(() => render("a\nb $ c", {}), /line 2: a `\$` that does not start/);
  assert.throws(() => render("$x/uppercase$", {}), /unknown directive/);
  assert.throws(() => render("$header()$", {}), /unknown directive/);
  assert.throws(() => render("$sep$", {}), /`sep` outside/);
});

test("prototype keys are not variables", () => {
  assert.equal(render("$constructor$$toString.x$", {}), "");
});

const markdown = require("../public/markdown.js");
const pipeline = require("../public/pipeline.js");

const file = (text) => ({ contents: Buffer.from(text).toString("base64") });
const run = (source, templateHtml, { files = {}, ...input } = {}, options) =>
  pipeline.build({ source, name: "t", templateHtml, template: "", styleValues: {}, files: new Map(Object.entries(files).map(([k, v]) => [k, file(v)])), ...input }, options);

test("a field is inline Markdown, a text of several lines block Markdown, and a list is a list", () => {
  const v = markdown.templateVariables(markdown.renderBody(`---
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

test("the page shows the fields that the template names, and no others", async () => {
  const { html, errors } = await run("---\ntitle: Hi\nversion: 3\nsecret: no\n---\nText\n", "<h1>$title$ $version$</h1>\n<main>$body$</main>\n");
  assert.deepEqual(errors, []);
  assert.match(html, /<body>\n<h1>Hi 3<\/h1>\n<main><p>Text<\/p>\n<\/main>\n<\/body>/);
  assert.doesNotMatch(html, /secret|>no</);
});

test("a template that cannot be used leaves the text alone and says so", async () => {
  const broken = await run("Text\n", "a\n$if(x)$\n$body$");
  assert.deepEqual(broken.errors, ["template.html, line 2: `if` is never closed with `endif`"]);
  assert.match(broken.html, /<body>\n<main>\n<p>Text<\/p>\n<\/main>/);
  const empty = await run("Text\n", "<main></main>");
  assert.deepEqual(empty.errors, ["template.html does not place the text: it has no $body$"]);
  assert.match(empty.html, /<p>Text<\/p>/);
});

test("HTML input is placed in the template too", async () => {
  const { html } = await run("<p>Raw</p>", "<main>$body$</main>\n", { markdownPreprocessing: false, completeHtml: false });
  assert.match(html, /<main><p>Raw<\/p>\n<\/main>/);
});

test("the template and the custom CSS can use images of the workspace", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const input = {
    files: { "assets/a b.svg": svg },
    template: "body { background: url('assets/a%20b.svg'); } p { background: url(https://e.org/x.png) }",
    customCss: "p { background: url(assets/gone.png); }",
  };
  const html = '<img class="logo" src="assets/a%20b.svg">\n<main>$body$</main>\n';
  const inline = await run("![b](assets/nope.png)\n", html, input);
  assert.match(inline.html, /<img class="logo" src="data:image\/svg\+xml;base64,[^"]+">/);
  assert.match(inline.css, /url\('data:image\/svg\+xml;base64,/);
  assert.match(inline.css, /https:\/\/e\.org\/x\.png/);
  assert.deepEqual(inline.errors, ["image: assets/nope.png not found", "custom.css: assets/gone.png not found"]);
  assert.deepEqual(inline.references, [
    { path: "assets/nope.png", kind: "image", found: false },
    { path: "assets/a b.svg", kind: "template.html", found: true },
    { path: "assets/a b.svg", kind: "style.css", found: true },
    { path: "assets/gone.png", kind: "custom.css", found: false },
  ]);
  const linked = await run("x\n", html, input, { linkFiles: true });
  assert.match(linked.html, /<img class="logo" src="assets\/a%20b\.svg">/);
  assert.match(linked.css, /url\('assets\/a%20b\.svg'\)/);
});

test("the built-in templates show a title block only when there is one", async () => {
  require("../public/default-template.js");
  for (const name of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${name}.js`);
  for (const { id, html: templateHtml } of globalThis.HELIUM_TEMPLATES.filter(({ id }) => id !== "letter")) {
    const plain = await run("Text\n", templateHtml);
    assert.match(plain.html, /<body>\n<main>\n<p>Text<\/p>\n\n<\/main>/, id);
    const full = await run("---\ntitle: T\nsubtitle: S\nauthor: [A, {name: B, affiliation: C, email: b@e.org}]\ndate: D\nabstract: Short.\n---\n", templateHtml);
    for (const [name, text] of Object.entries({ title: "T", subtitle: "S", date: "D", name: "A", affiliation: "C" })) {
      assert.match(full.html, new RegExp(`class="${name}">${text}<`), `${id} ${name}`);
    }
    if (["slides", "sheet"].includes(id)) assert.doesNotMatch(full.html, /Short\./, `${id} has no abstract`);
    else assert.match(full.html, /<(div|p) class="(front-title )?abstract-title"><\/\1>\nShort\.\n/, id);
    assert.deepEqual(full.errors, []);
  }
});
