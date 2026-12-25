const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const zip = require("../public/zip.js");
const workspace = require("../public/workspace.js");
const pipeline = require("../public/pipeline.js");
const assets = require("../public/workspace-assets.js");
const { readWorkspace } = require("../scripts/helium.js");

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);
const python = (code, ...args) => execFileSync("python3", ["-I", "-c", code, ...args], { encoding: "utf8" });
const doc = { name: "Paper", source: "# Ä\n", templateHtml: "<main>$body$</main>", template: "p {}", templateId: "article", styleValues: { x: 1 }, markdownPreprocessing: true, completeHtml: false, customCss: "h1 { color: red }\n" };
const image = Uint8Array.from({ length: 300 }, (_, i) => i % 256);

test("a .zip is read back, and other programs read it", async () => {
  const data = zip.create([{ name: "main.md", data: "# Ä\n" }, { name: "assets/ü.bin", data: image }, { name: "empty", data: "" }]);
  const files = await zip.read(data);
  assert.deepEqual(files.map(({ name }) => name), ["main.md", "assets/ü.bin", "empty"]);
  assert.equal(text(files[0].data), "# Ä\n");
  assert.deepEqual(files[1].data, image);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "helium-zip-")), "x.zip");
  fs.writeFileSync(file, data);
  assert.equal(python("import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print(z.testzip(), z.read('main.md').decode().strip(), len(z.read('assets/ü.bin')))", file).trim(), "None # Ä 300");
});

test("a compressed .zip from another program is read, a damaged one is refused", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "helium-zip-")), "x.zip");
  python("import sys, zipfile; z = zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED); z.writestr('paper/', ''); z.writestr('paper/main.md', 'word ' * 500); z.close()", file);
  const data = new Uint8Array(fs.readFileSync(file));
  const files = await zip.read(data);
  assert.deepEqual(files.map(({ name }) => name), ["paper/main.md"]);
  assert.equal(text(files[0].data), "word ".repeat(500));
  const broken = data.slice();
  broken[85] ^= 0xff; // in the compressed text
  await assert.rejects(zip.read(broken), /damaged/);
  await assert.rejects(zip.read(bytes("not a zip, but long enough to have an end record")), /not a \.zip/);
  await assert.rejects(zip.read(data.subarray(0, data.length - 30)), /damaged/);
});

test("a project comes back from its .zip, also from inside a folder", async () => {
  const files = workspace.projectFiles(doc, [{ path: "assets/a.png", data: image }]);
  assert.deepEqual(files.map(({ name }) => name), ["main.md", "template.html", "style.css", "custom.css", "settings.json", "assets/a.png"]);
  assert.doesNotMatch(files[4].data, /customCss/);
  for (const folder of ["", "paper/"]) {
    const entries = await zip.read(zip.create([...files.map(({ name, data }) => ({ name: folder + name, data })),
      { name: `__MACOSX/${folder}main.md`, data: "x" }, { name: `${folder}assets/.DS_Store`, data: "x" }]));
    const opened = workspace.openProject(entries);
    assert.deepEqual(opened.changes, doc);
    assert.deepEqual(opened.assets, [{ path: "assets/a.png", data: image }]);
  }
  assert.throws(() => workspace.openProject([{ name: "index.html", data: bytes("") }]), /no main\.md/);
});

test("the command line reads the folder of the .zip", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helium-zip-"));
  for (const { name, data } of workspace.projectFiles(doc)) fs.writeFileSync(path.join(dir, name), data);
  const read = await readWorkspace(dir);
  assert.deepEqual([read.source, read.templateHtml, read.template, read.customCss, read.styleValues], [doc.source, doc.templateHtml, doc.template, doc.customCss, doc.styleValues]);
});

test("the HTML export links the images of the workspace", async () => {
  const files = new Map([["assets/a b.svg", await assets.asset("assets/a b.svg", bytes("<svg/>"))]]);
  const input = { source: "![A](assets/a%20b.svg)\n", name: "n", template: "", customCss: 'p { background: url("assets/a%20b.svg") }', styleValues: {}, files };
  const linked = await pipeline.build(input, { stylesheetHref: "style.css", linkFiles: true });
  assert.match(linked.html, /<img src="assets\/a%20b\.svg"/);
  assert.match(linked.css, /url\("assets\/a%20b\.svg"\)/);
  assert.deepEqual(linked.errors, []);
  assert.match((await pipeline.build(input)).html, /<img src="data:image\/svg/);
});
