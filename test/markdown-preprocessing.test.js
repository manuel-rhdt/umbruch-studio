const test = require("node:test");
const assert = require("node:assert/strict");
const pipeline = require("../public/pipeline.js");
const workspace = require("../public/workspace.js");
const storage = require("../public/storage.js");
const { library } = require("./library-helpers.js");

test("turning Markdown preprocessing off sends the unchanged source to the renderer", async () => {
  const source = '<!doctype html><html><head><style>@page { size: A5 }</style></head><body><p>*literal*</p></body></html>';
  const document = { source };
  const raw = await pipeline.build({ ...document, markdownPreprocessing: false });
  assert.equal(raw.html, source);
  const markdown = await pipeline.build({ ...document, markdownPreprocessing: true }, { styles: library.files });
  assert.notEqual(markdown.html, source);
  assert.equal(document.source, source);
});

test("workspace settings preserve the toggle and old files enable Markdown", () => {
  const doc = { name: "Example", source: "text", markdownPreprocessing: false };
  const files = workspace.files(doc);
  assert.equal(workspace.parse([{ name: "settings.json", text: files["settings.json"] }]).markdownPreprocessing, false);
  assert.equal(workspace.parse([{ name: "workspace.json", text: workspace.serialize(doc) }]).markdownPreprocessing, false);
  assert.equal(workspace.parse([{ name: "settings.json", text: '{"templateId":"default"}' }]).markdownPreprocessing, undefined);
  assert.ok(storage.DOC_FIELDS.includes("markdownPreprocessing"));
});

test("HTML fragments have the style and the custom CSS; complete documents pass through", async () => {
  const source = '<p class="sample">Hello</p>';
  const customCss = '@import "article.css";\n.sample { color: blue }';
  const document = { source, customCss, name: "Example", markdownPreprocessing: false };
  const fragment = await pipeline.build({ ...document, completeHtml: false }, { styles: library.files });
  assert.match(fragment.html, /<main>\s*<p class="sample">Hello<\/p>/);
  const at = fragment.css.indexOf("--column-gap");
  assert.ok(at > 0 && at < fragment.css.indexOf(".sample { color: blue }"));
  const direct = await pipeline.build({ ...document, completeHtml: true });
  assert.equal(direct.html, source);
  assert.equal(direct.css, "");
});
