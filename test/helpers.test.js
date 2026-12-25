const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const workspace = require("../public/workspace.js");
const map = require("../public/scroll-map.js");
const log = require("../public/log-parse.js");
const latency = require("../public/latency.js");
const diff = require("../public/pixel-diff.js");
const { version } = require("../scripts/version-umbruch.js");

test("an exported workspace is imported again", () => {
  const doc = { name: "n", source: "# a", templateHtml: "$body$", template: "p {}", templateId: "default", styleValues: { x: 1 } };
  const files = workspace.files(doc);
  assert.deepEqual(workspace.parse([{ name: "n-workspace.json", text: files["workspace.json"] }]), doc);
  const separate = ["main.md", "template.html", "style.css", "settings.json"].map((name) => ({ name, text: files[name] }));
  assert.deepEqual(workspace.parse(separate), doc);
  assert.throws(() => workspace.parse([{ name: "x.json", text: "{}" }]));
});

test("the editor imports CSS as custom rules while retaining older workspace imports", () => {
  const css = { name: "style.css", text: "p { color: red }" };
  assert.deepEqual(workspace.parse([css], { cssAsCustom: true }), { customCss: css.text });
  assert.deepEqual(workspace.parse([css, { name: "template.html", text: "$body$" }], { cssAsCustom: true }), { template: css.text, templateHtml: "$body$" });
  const doc = { name: "n", source: "# a", templateHtml: "$body$", template: css.text, templateId: "default", styleValues: {}, customCss: "h1 { color: blue }" };
  const files = workspace.files(doc);
  const oldExport = ["main.md", "template.html", "style.css", "settings.json"].map((name) => ({ name, text: files[name] }));
  assert.deepEqual(workspace.parse(oldExport, { cssAsCustom: true }), doc);
  assert.deepEqual(workspace.parse([{ name: "workspace.json", text: files["workspace.json"] }], { cssAsCustom: true }), doc);
});

test("lines and places in the preview, from given heights", () => {
  const points = [{ line: 2, y: 100 }, { line: 4, y: 300 }];
  const yOf = (p) => p.y;
  assert.equal(map.yOfLine(points, 1, yOf), 50);
  assert.equal(map.yOfLine(points, 3, yOf), 200);
  assert.equal(map.lineAtY(points, 200, yOf), 3);
  assert.equal(map.yOfLine([], 1, yOf), null);
  assert.equal(map.lineAtEditorHeight(25, (h) => Math.floor(h / 10), (l) => l * 10), 2.5);
});

test("missing characters are read from the renderer's report", () => {
  const text = [
    "warning: 1 character cannot be rendered, because no installed font has a glyph for it:",
    "  U+4E2D '中' (2 occurrences), e.g. in \"a 中 b\"",
    "      font-family: serif; font: TeXGyreTermes-Regular",
  ].join("\n");
  assert.deepEqual(log.missingCharacters(text), ["U+4E2D '中'"]);
  assert.equal(log.entries(text).length, 1);
});

test("latency is split by whether a layout ran meanwhile", () => {
  const result = latency.summary([[0, 10], [100, 180]], [[110, 160]]);
  assert.deepEqual(result, { idle: { count: 1, p95: 10 }, layout: { count: 1, p95: 80 } });
});

test("a line moved by one pixel is flagged", () => {
  const page = (row) => {
    const data = new Uint8ClampedArray(8 * 8 * 4).fill(255);
    for (let x = 0; x < 8; x++) data.set([0, 0, 0, 255], 4 * (row * 8 + x));
    return { data, width: 8, height: 8 };
  };
  assert.equal(diff.compare(page(3), page(3)), 0);
  assert.ok(diff.compare(page(3), page(4)) > 0.5);
});

test("the renderer's directory is named after its content", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helium-"));
  fs.mkdirSync(path.join(dir, "umbruch"));
  for (const name of ["umbruch_wasm.js", "umbruch_wasm_bg.wasm", "version.json"]) fs.writeFileSync(path.join(dir, "umbruch", name), name);
  for (const name of ["app.js", "viewer-worker.js", "gpu-viewer.js", "compare.js"]) fs.copyFileSync(path.join(__dirname, "../public", name), path.join(dir, name));
  const to = version(dir);
  assert.ok(fs.existsSync(path.join(dir, to, "umbruch_wasm_bg.wasm")));
  assert.ok(fs.readFileSync(path.join(dir, "app.js"), "utf8").includes(`./${to}/version.json`));
  assert.ok(fs.readFileSync(path.join(dir, "viewer-worker.js"), "utf8").includes(`./${to}/umbruch_wasm.js`));
  fs.rmSync(dir, { recursive: true });
});

test("a cross-reference to nothing is reported once, also from the abstract and a footnote", () => {
  const { renderBody } = require("../public/markdown.js");
  const { errors } = renderBody("---\nabstract: See @sec-gone and @sec-a.\n---\n\n# A {#sec-a}\n\n@sec-a, @eq-no, @eq-no.[^1]\n\n[^1]: And @fig-no.");
  assert.deepEqual(errors, ["sec-gone", "eq-no", "fig-no"].map((id) => `cross-reference: no element has the id ${id}`));
});
