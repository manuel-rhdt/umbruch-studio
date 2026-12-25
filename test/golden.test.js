// The golden corpus: every document in test/golden/*.md is rendered by the Markdown stage and compared
// with the committed output (`<name>.html`, `<name>.model.json`). A change that alters the output on
// purpose is made visible by `node scripts/update-golden.js` and the resulting diff.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { goldenDir, goldenNames, goldenOutputs } = require("./golden-helpers.js");

for (const name of goldenNames()) {
  test(`golden: ${name}`, async () => {
    const { html, model } = await goldenOutputs(name);
    const expectedHtml = fs.readFileSync(path.join(goldenDir, `${name}.html`), "utf8");
    const expectedModel = JSON.parse(fs.readFileSync(path.join(goldenDir, `${name}.model.json`), "utf8"));
    assert.equal(html, expectedHtml);
    assert.deepEqual(JSON.parse(JSON.stringify(model)), expectedModel);
  });
}

// the boundary: body_html and model are all that the template needs, and they survive
// being sent through JSON (as they will between a worker and the page)
test("boundary: the template variables are the same after JSON, for the whole corpus", () => {
  const markdown = require("../public/markdown.js");
  for (const name of goldenNames()) {
    const { body_html, model } = markdown.renderBody(fs.readFileSync(path.join(goldenDir, `${name}.md`), "utf8"), {});
    const sent = JSON.parse(JSON.stringify({ body_html, model }));
    assert.deepEqual(markdown.templateVariables(sent), markdown.templateVariables({ body_html, model }), name);
  }
});

test("boundary: body_html has no title block, and the model has the target index", () => {
  const markdown = require("../public/markdown.js");
  const source = fs.readFileSync(path.join(goldenDir, "regression.md"), "utf8");
  const { body_html, model } = markdown.renderBody(source, {});
  assert.doesNotMatch(body_html, /<header>|<main>|class="title"/);
  assert.equal(model.meta.subtitle, "Every construct the Markdown stage handles");
  assert.equal(model.ids["thm-main"], "div");
  assert.equal(model.ids["sec-math"], "h3");
  assert.equal(model.ids["eq-system"], "div");
});

test("golden: the corpus covers the seven templates, the regression document and citations", () => {
  assert.deepEqual(goldenNames(), ["article", "book", "citations", "default", "letter", "regression", "report", "sheet", "slides"]);
});
