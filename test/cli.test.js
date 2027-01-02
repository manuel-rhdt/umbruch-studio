// The command line builds a workspace folder with the same pipeline as the page: the HTML is the one that
// public/pipeline.js gives for the same files, and a PDF comes out of the same HTML.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { run, readWorkspace } = require("../scripts/umbruch-studio.js");
const pipeline = require("../public/pipeline.js");
const { library } = require("./library-helpers.js");
const { goldenDir, goldenNames } = require("./golden-helpers.js");

const quiet = { stderr: { write() {} } };
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#cde"/></svg>';
const bib = `@book{doe2024, author = {Doe, Jane}, title = {Writing}, publisher = {Press}, year = 2024}\n`;
const hasUmbruch = fs.existsSync(path.join(__dirname, "../public/umbruch/umbruch_wasm_bg.wasm"));

function workspace(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helium-cli-"));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

for (const name of goldenNames()) {
  test(`cli: ${name} gives the HTML that the pipeline gives`, async () => {
    const dir = workspace({ "main.md": fs.readFileSync(path.join(goldenDir, `${name}.md`), "utf8"), "assets/box.svg": svg });
    const out = path.join(dir, "out.html");
    await run([dir, "-o", out], quiet);
    const expected = await pipeline.build(await readWorkspace(dir), { styles: library.files });
    assert.equal(fs.readFileSync(out, "utf8"), expected.html);
  });
}

test("cli: files under assets/ are found by the document (an image becomes a data URI)", async () => {
  const dir = workspace({ "main.md": "![A box](assets/box.svg)\n", "assets/box.svg": svg });
  const out = path.join(dir, "out.html");
  await run([dir, "-o", out], quiet);
  assert.match(fs.readFileSync(out, "utf8"), /<img src="data:image\/svg\+xml;base64,/);
});

test("cli: citations from a .bib file are formatted, with a bibliography", async () => {
  const dir = workspace({
    "main.md": "---\ntitle: T\nbibliography: assets/refs.bib\n---\n\nSee [@doe2024, p. 3] and @doe2024, and [@nobody].\n",
    "assets/refs.bib": bib,
  });
  const out = path.join(dir, "out.html");
  const messages = [];
  const result = await run([dir, "-o", out], { stderr: { write: (text) => messages.push(text) } });
  const html = fs.readFileSync(out, "utf8");
  const text = html.replace(/<a class="xref xref-cite"[^>]*>(.*?)<\/a>/g, "$1");
  assert.match(text, /\(Doe, 2024, p\. 3\)/);
  assert.match(text, /\(Doe, 2024\)/);
  assert.match(html, /role="doc-bibliography"/);
  assert.deepEqual(result.errors, ["citation: unknown key @nobody"]);
  assert.deepEqual(messages, ["[WARN markdown] citation: unknown key @nobody\n"]);
});

test("cli: custom.css chooses the style, one of the folder or of the Studio", async () => {
  const html = async (files) => {
    const dir = workspace({ "main.md": "# Hello\n", ...files });
    await run([dir, "-o", path.join(dir, "out.html")], quiet);
    return fs.readFileSync(path.join(dir, "out.html"), "utf8");
  };
  assert.equal(await html({}), await html({ "custom.css": '@import "default.css";\n' }));
  assert.match(await html({ "custom.css": '@import "slides.css";\n' }), /--slide-format/);
  const own = await html({ "custom.css": '@import "thesis.css";\n', "thesis.css": '@import "slides.css";\nbody { color: red; }' });
  assert.match(own, /--slide-format[^]*body \{ color: red; \}/);
  assert.match(await html({ "custom.css": '@import "book.css";', "book.css": "body { color: blue; }" }), /<style>\nbody \{ color: blue; \}/);
  assert.match(await html({ "settings.json": '{"templateId":"slides"}', "style.css": "p {}", "template.html": "$body$" }), /--slide-format/, "a folder of the older kind");
});

test("cli: fields that the style does not show are noted", async () => {
  const dir = workspace({ "main.md": "---\ntitle: T\nsubtitel: S\nversion: 2\n---\nx\n", "custom.css": '@import "article.css";\n.field-version { display: block; }' });
  const messages = [];
  const result = await run([dir, "-o", path.join(dir, "out.html")], { stderr: { write: (text) => messages.push(text) } });
  assert.match(fs.readFileSync(path.join(dir, "out.html"), "utf8"), /<h1 class="title">T<\/h1>/);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(messages, ["[NOTE] front matter: the style does not show subtitel (subtitle?)\n"]);
});

test("cli: --watch builds again after a change, also after one that could not be built", async () => {
  const dir = workspace({ "main.md": "one\n" });
  const out = path.join(dir, "out.html");
  const written = [];
  const io = { stdout: { write: (text) => written.push(text) }, stderr: { write: (text) => written.push(text) } };
  const { stop } = await run([dir, "-o", out, "--watch"], io);
  const until = async (what) => {
    for (let i = 0; i < 100 && !what(); i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(what(), written.join(""));
  };
  const shows = (text) => () => fs.readFileSync(out, "utf8").includes(text);
  try {
    assert.ok(shows("<p>one</p>")());
    fs.writeFileSync(path.join(dir, "main.md"), "two\n");
    await until(shows("<p>two</p>"));
    fs.writeFileSync(path.join(dir, "settings.json"), "{");
    await until(() => written.join("").includes("settings.json is not valid JSON"));
    fs.writeFileSync(path.join(dir, "settings.json"), '{"customCss":""}');
    fs.writeFileSync(path.join(dir, "custom.css"), "p { color: red }");
    await until(shows("p { color: red }"));
    const count = written.length;
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(written.length, count, "its own output is not a change");
  } finally {
    stop();
  }
});

test("cli: a folder without main.md, a bad option and a bad output name are errors", async () => {
  await assert.rejects(run([workspace({ "style.css": "" }), "-o", "x.html"], quiet), /has no main\.md/);
  await assert.rejects(run(["--nope"], quiet), /unknown option --nope/);
  await assert.rejects(run([workspace({ "main.md": "x" }), "-o", "out.txt"], quiet), /must end in \.html or \.pdf/);
  await assert.rejects(run([], quiet), /usage:/);
});

test("cli: a PDF comes out of the same HTML", { skip: hasUmbruch ? false : "public/umbruch is missing (run scripts/fetch-umbruch.sh)" }, async () => {
  const dir = workspace({ "main.md": "---\ntitle: PDF test\n---\n\nHello $x^2$.\n" });
  const out = path.join(dir, "out.pdf");
  const result = await run([dir, "-o", out], quiet);
  const pdf = fs.readFileSync(out);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(result.pages, 1);
});

test("the title of the document is plain text: math as TeX, no emphasis marks", async () => {
  const pipelineModule = require("../public/pipeline.js");
  const built = await pipelineModule.build({ source: "---\ntitle: On $\\hbar$ and *emphasis*\n---\n\nx\n", name: "n" }, { styles: library.files });
  assert.match(built.html, /<title>On \\hbar and emphasis<\/title>/);
});
