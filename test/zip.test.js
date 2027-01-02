const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const zip = require("../public/zip.js");
const workspace = require("../public/workspace.js");
const pipeline = require("../public/pipeline.js");
const imports = require("../public/css-imports.js");
const assets = require("../public/workspace-assets.js");
const { library } = require("./library-helpers.js");
const { readWorkspace } = require("../scripts/umbruch-studio.js");

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);
const python = (code, ...args) => execFileSync("python3", ["-I", "-c", code, ...args], { encoding: "utf8" });
const doc = { name: "Paper", source: "# Ä\n", customCss: '@import "thesis.css";\n\nh1 { color: red }\n', markdownPreprocessing: true, completeHtml: false };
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

const thesis = { path: "thesis.css", data: bytes('@import "book.css";\n') };
const project = () => {
  const own = [{ path: "assets/a.png", data: image }, thesis];
  const { files: imported } = imports.resolve(doc.customCss, { read: (path) => path === "thesis.css" ? text(thesis.data) : undefined, builtIn: library.files });
  return { own, files: workspace.projectFiles(doc, own, imported) };
};

test("a project comes back from its .zip, also from inside a folder", async () => {
  const { own, files } = project();
  assert.deepEqual(files.map(({ name }) => name), ["main.md", "custom.css", "settings.json", "book.css", "blocks.css", "assets/a.png", "thesis.css", "README.md"]);
  assert.doesNotMatch(files[2].data, /customCss|source/);
  for (const folder of ["", "paper/"]) {
    const entries = await zip.read(zip.create([...files.map(({ name, data }) => ({ name: folder + name, data })),
      { name: `__MACOSX/${folder}main.md`, data: "x" }, { name: `${folder}assets/.DS_Store`, data: "x" }]));
    const opened = workspace.openProject(entries, library.files);
    assert.deepEqual(opened.changes, doc);
    assert.deepEqual(opened.assets, own, "the styles of the Studio are not files of the document");
    const changed = entries.map((entry) => entry.name.endsWith("book.css") ? { ...entry, data: bytes("p {}") } : entry);
    assert.deepEqual(workspace.openProject(changed, library.files).assets.map(({ path }) => path), ["book.css", "blocks.css", "assets/a.png", "thesis.css"], "unless one was changed");
  }
  assert.throws(() => workspace.openProject([{ name: "index.html", data: bytes("") }]), /no main\.md/);
});

test("a project of the older kind opens with the style that was its template", () => {
  const entries = Object.entries({ "main.md": "x", "template.html": "$body$", "style.css": "p {}", "custom.css": "h1 {}", "settings.json": '{"templateId":"book","name":"Old"}' }).map(([name, data]) => ({ name, data: bytes(data) }));
  const { changes, assets: files } = workspace.openProject(entries, library.files);
  assert.deepEqual(files, []);
  assert.deepEqual(workspace.adopt(changes, library.files), { name: "Old", source: "x", customCss: '@import "book.css";\n\nh1 {}' });
});

test("the command line reads the folder of the .zip", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helium-zip-"));
  fs.mkdirSync(path.join(dir, "assets"));
  for (const { name, data } of project().files) fs.writeFileSync(path.join(dir, name), data);
  const read = await readWorkspace(dir);
  assert.deepEqual([read.source, read.customCss, read.name], [doc.source, doc.customCss, doc.name]);
  assert.deepEqual([...read.files.keys()], ["blocks.css", "book.css", "thesis.css", "assets/a.png"]);
  const { errors } = await pipeline.build(read); // without the styles of the Studio: the folder has all of it
  assert.deepEqual(errors, []);
});

test("the HTML export links the images of the workspace", async () => {
  const files = new Map([["assets/a b.svg", await assets.asset("assets/a b.svg", bytes("<svg/>"))]]);
  const input = { source: "![A](assets/a%20b.svg)\n", name: "n", customCss: 'p { background: url("assets/a%20b.svg") }', files };
  const linked = await pipeline.build(input, { stylesheetHref: "style.css", linkFiles: true, styles: library.files });
  assert.match(linked.html, /<img src="assets\/a%20b\.svg"/);
  assert.match(linked.css, /url\("assets\/a%20b\.svg"\)/);
  assert.deepEqual(linked.errors, []);
  assert.match((await pipeline.build(input, { styles: library.files })).html, /<img src="data:image\/svg/);
});
