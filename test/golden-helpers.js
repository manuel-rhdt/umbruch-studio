// Shared by test/golden.test.js and scripts/update-golden.js: renders each document of the golden
// corpus (test/golden/*.md) with the Markdown stage.
const fs = require("node:fs");
const path = require("node:path");
const markdown = require("../public/markdown.js");
const { fillTemplate } = require("../public/pipeline.js");
require("../public/default-template.js");
for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${file}.js`);

const goldenDir = path.join(__dirname, "golden");
// a document has the template that it is named after, else the default one
const goldenTemplate = (name) => (globalThis.HELIUM_TEMPLATES.find(({ id }) => id === name) ?? globalThis.HELIUM_TEMPLATES[0]).html;
const goldenNames = () =>
  fs.readdirSync(goldenDir).filter((file) => file.endsWith(".md")).map((file) => file.slice(0, -3)).sort();

// async, since citations are prepared (the bibliography is read from test/golden/assets/ when there is one)
async function goldenOutputs(name) {
  const source = fs.readFileSync(path.join(goldenDir, `${name}.md`), "utf8");
  const frontMatter = markdown.splitFrontMatter(source);
  let citations;
  if (Object.hasOwn(frontMatter.meta, "bibliography")) {
    const { citationLoaders } = require("../scripts/helium.js");
    const read = (file) => (fs.existsSync(path.join(goldenDir, file)) ? fs.readFileSync(path.join(goldenDir, file), "utf8") : undefined);
    citations = await require("../public/citations.js").prepare(frontMatter.meta, read, citationLoaders);
  }
  const { body_html, model, errors } = markdown.renderBody(source, { frontMatter, citations });
  const html = fillTemplate(goldenTemplate(name), markdown.templateVariables({ body_html, model }), errors);
  return { html, body_html, model: { ...model, errors } };
}

module.exports = { goldenDir, goldenNames, goldenOutputs };
