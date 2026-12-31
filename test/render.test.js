// Renders with the real umbruch WebAssembly module that the page runs in its worker
// (public/umbruch, from scripts/fetch-umbruch.sh).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const zlib = require("node:zlib");

const pkg = path.join(__dirname, "../public/umbruch");
const wasm = path.join(pkg, "umbruch_wasm_bg.wasm");
const needsWasm = { skip: fs.existsSync(wasm) ? false : "public/umbruch is missing (run scripts/fetch-umbruch.sh)" };

let loaded;
function renderer() {
  loaded ??= import(pathToFileURL(path.join(pkg, "umbruch_wasm.js")).href).then(async (module) => {
    await module.default({ module_or_path: fs.readFileSync(wasm) });
    return module.render;
  });
  return loaded;
}

async function render(html) {
  const result = (await renderer())(html);
  const copy = { pdf: result.pdf, pages: result.pages, log: result.log, error: result.error };
  result.free();
  return copy;
}

// The PDF's text with every Flate stream inflated: font names are in compressed object streams.
function pdfText(pdf) {
  const bytes = Buffer.from(pdf);
  const parts = [bytes.toString("latin1")];
  for (let at = bytes.indexOf("stream"); at !== -1; at = bytes.indexOf("stream", at + 1)) {
    const start = bytes[at + 6] === 0x0d ? at + 8 : at + 7;
    const end = bytes.indexOf("endstream", start);
    if (end === -1) break;
    try {
      parts.push(zlib.inflateSync(bytes.subarray(start, end)).toString("latin1"));
    } catch {
      /* not a Flate stream */
    }
  }
  return parts.join("\n");
}

const isPdf = (pdf) => Buffer.from(pdf).subarray(0, 5).toString() === "%PDF-";
const page = (body, head = "") => `<!DOCTYPE html><html lang="en"><head><title>t</title>${head}</head><body>${body}</body></html>`;

test("renders a document to a PDF without noise in the log", needsWasm, async () => {
  const { pdf, error, log } = await render(page("<h1>Hello</h1><p>World</p>"));
  assert.equal(error, undefined);
  assert.ok(isPdf(pdf));
  assert.equal(log, "", "the warnings of the built-in style sheet are not reported");
});

test("Markdown footnotes reach the native footnote area and fenced code keeps its colors in PDF", needsWasm, async () => {
  const markdown = require("../public/markdown.js");
  const styles = require("../public/styles.js");
  const source = 'Text[^note] after the reference.\n\n[^note]: The page note.\n\n```js\nconst tag = "example"; // comment\n```\n';
  const { pdf, error, log } = await render(styles.buildDocument(markdown.render(source), "", {}, "Native footnotes and code"));
  assert.equal(error, undefined);
  assert.equal(log, "");
  const text = pdfText(pdf);
  assert.match(text, /\/Contents \(Footnote 1\)/);
  const destination = text.match(/\(fn1\) \[ \d+ \d+ R \/XYZ [\d.]+ ([\d.]+) null \]/);
  assert.ok(destination && Number(destination[1]) < 160, "the native footnote destination is near the bottom of the page");
  const colors = text.match(/\b0\.\d+ 0\.\d+ 0\.\d+ rg\b/g) ?? [];
  assert.ok(new Set(colors).size >= 3, "the PDF paints multiple token colors");
});

test("renders the example document with math", needsWasm, async () => {
  global.window = {};
  require("../public/example.js");
  require("../public/default-template.js");
  const markdown = require("../public/markdown.js");
  const styles = require("../public/styles.js");
  const html = styles.buildDocument(markdown.render(global.window.HELIUM_EXAMPLE), globalThis.HELIUM_DEFAULT_TEMPLATE, {}, "Example");
  const { pdf, error, pages } = await render(html);
  assert.equal(error, undefined);
  assert.ok(isPdf(pdf));
  assert.ok(pages >= 1);
  assert.ok(pdf.length < 1024 * 1024, "the PDF is small because fonts are subset");
});

test("renders every font of the default template, without warnings about its style sheet", needsWasm, async () => {
  require("../public/default-template.js");
  const styles = require("../public/styles.js");
  const template = globalThis.HELIUM_DEFAULT_TEMPLATE;
  const font = styles.parseTemplate(template).sections.flatMap((s) => s.settings).find((s) => s.id === "font");
  for (const { value } of font.options) {
    const html = styles.buildDocument("<p>Some <strong>bold</strong> and <em>italic</em> text.</p>", template, { "font": value }, "t");
    const { pdf, error, log } = await render(html);
    assert.equal(error, undefined, value);
    assert.ok(isPdf(pdf), value);
    assert.equal(log, "", value);
  }
});

test("the document font setting selects the requested built-in face", needsWasm, async () => {
  require("../public/default-template.js");
  const styles = require("../public/styles.js");
  for (const [value, expected] of [
    ['"TeX Gyre Termes", serif', /TeXGyreTermes-Regular/],
    ['"TeX Gyre Heros", sans-serif', /TeXGyreHeros-Regular/],
    ['"TeX Gyre Cursor", monospace', /TeXGyreCursor-Regular/],
  ]) {
    const html = styles.buildDocument("<p>A paragraph of ordinary text.</p>", globalThis.HELIUM_DEFAULT_TEMPLATE, { "font": value }, "t");
    const { pdf, error } = await render(html);
    assert.equal(error, undefined);
    assert.match(pdfText(pdf), expected, value);
  }
});

test("the example of every template renders without warnings", needsWasm, async () => {
  global.window ??= {};
  require("../public/example.js");
  require("../public/default-template.js");
  for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${file}.js`);
  const assets = require("../public/workspace-assets.js");
  const pipeline = require("../public/pipeline.js");
  const { citationLoaders } = require("../scripts/helium.js");
  for (const template of globalThis.HELIUM_TEMPLATES) {
    const files = new Map((await assets.fromTexts(template.files)).map((file) => [file.path, file]));
    const doc = await pipeline.build({ source: template.example ?? global.window.HELIUM_EXAMPLE, name: template.name,
      template: template.css, templateHtml: template.html, customCss: template.exampleCss, files }, { citationLoaders });
    assert.deepEqual(doc.errors, [], template.id);
    assert.deepEqual(doc.references.filter(({ found }) => !found), [], template.id);
    assert.deepEqual([...files.keys()].sort(), doc.references.map(({ path }) => path).sort(), `${template.id}: no file without a use`);
    const { pdf, error, log } = await render(doc.html);
    assert.equal(error, undefined, template.id);
    assert.ok(isPdf(pdf), template.id);
    assert.equal(log, "", template.id);
  }
});

test("a block with a class of one's own has no empty line above its content, and a labelled one keeps its label", needsWasm, async () => {
  const pipeline = require("../public/pipeline.js");
  const { css: template, html: templateHtml } = globalThis.HELIUM_TEMPLATES.find(({ id }) => id === "blank");
  const height = async (source, selector) => {
    const { html } = await pipeline.build({ source, name: "t", template, templateHtml });
    await renderer(); // (it starts the module)
    const { Server } = await import(pathToFileURL(path.join(pkg, "umbruch_wasm.js")).href);
    return new Server().layout(html, { select: { selector } }).elements[0].fragments[0];
  };
  const own = await height("::: mine\n- item\n:::\n\n- item\n", ".mine");
  const list = await height("::: mine\n- item\n:::\n\n- item\n", "main > ul");
  assert.ok(Math.abs(own.height - list.height) < 0.5, `${own.height} and ${list.height}`);
  assert.ok((await height("::: theorem\n- item\n:::\n", ".theorem")).height > list.height * 1.8);
});

test("the colours of the text and the links are options of every template", needsWasm, async () => {
  const pipeline = require("../public/pipeline.js");
  for (const { id, css: template, html: templateHtml } of globalThis.HELIUM_TEMPLATES) {
    const colours = async (customCss) => {
      const { html } = await pipeline.build({ source: "Text and [link](https://example.org).", name: "t", template, templateHtml, customCss });
      return new Set(pdfText((await render(html)).pdf).match(/\b[\d.]+ [\d.]+ [\d.]+ rg\b/g));
    };
    const before = await colours("");
    const after = await colours(":root { --text-color: #ff0000; --link-color: #00ff00; }");
    for (const colour of ["1 0 0 rg", "0 1 0 rg"]) assert.ok(!before.has(colour) && after.has(colour), `${id}: ${colour} in ${[...after]}`);
  }
});

test("template page-size options reach every page of the rendered PDF", needsWasm, async () => {
  require("../public/default-template.js");
  for (const file of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${file}.js`);
  const styles = require("../public/styles.js");
  for (const id of ["default", "article", "report"]) {
    const template = globalThis.HELIUM_TEMPLATES.find((t) => t.id === id);
    const html = styles.buildDocument("<header><h1 class=\"title\">Title</h1></header><main><p>Text.</p></main>",
      template.css, { "page-size": "letter" }, "t");
    const { pdf, error, log } = await render(html);
    assert.equal(error, undefined, id);
    assert.equal(log, "", id);
    const boxes = [...pdfText(pdf).matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
    assert.ok(boxes.length, `${id}: page dimensions exist`);
    for (const box of boxes) assert.deepEqual(box.slice(1).map(Number), [612, 792], id);
  }
});

test("page numbers follow the setting", needsWasm, async () => {
  require("../public/default-template.js");
  const styles = require("../public/styles.js");
  const template = globalThis.HELIUM_DEFAULT_TEMPLATE;
  const body = `<p>${"word ".repeat(1500)}</p>`;
  const numbered = await render(styles.buildDocument(body, template, {}, "t"));
  const plain = await render(styles.buildDocument(body, template, { "page-numbers": "page-numbers-none" }, "t"));
  assert.ok(numbered.pages >= 2);
  assert.equal(numbered.log, "");
  assert.ok(Buffer.from(numbered.pdf).length > Buffer.from(plain.pdf).length, "the numbered PDF draws more");
});

test("only the built-in fonts exist, so the output does not depend on the machine", needsWasm, async () => {
  // "Latin Modern Roman" is installed on many developer machines; the browser build has no system fonts
  const { pdf, error } = await render(page("<p style=\"font-family: 'Latin Modern Roman', serif\">Some text</p>"));
  assert.equal(error, undefined);
  const text = pdfText(pdf);
  assert.ok(!text.includes("LMRoman"), "an installed font was embedded");
  assert.ok(text.includes("TeXGyreTermes"), "the built-in serif font was not used");
});

test("a problem in the user's CSS shows up in the log", needsWasm, async () => {
  const { error, log } = await render(page("<p>x</p>", "<style>p { colr: red }</style>"));
  assert.equal(error, undefined);
  assert.match(log, /\bWARN\b.*colr/);
});

test("images are only loaded from data: URIs", needsWasm, async () => {
  const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const { error, pdf } = await render(page(`<img src="${dot}" width="20" height="20"><img src="photo.png">`));
  assert.equal(error, undefined, "a missing file must not fail the document");
  assert.ok(isPdf(pdf));
});

test("a relative workspace image is embedded in the PDF", needsWasm, async () => {
  const markdown = require("../public/markdown.js");
  const workspaceAssets = require("../public/workspace-assets.js");
  const contents = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const files = new Map([["assets/diagram.png", { contents }]]);
  const { html } = markdown.renderDocument("![Diagram](assets/diagram.png)", {
    resolveImage: (src) => workspaceAssets.imageUrl(src, files),
  });
  const { pdf, error } = await render(page(html));
  assert.equal(error, undefined);
  assert.match(pdfText(pdf), /\/Subtype\s*\/Image\b/);
});

test("the log lines are the ones the page parses", needsWasm, async () => {
  // public/app.js: /^\[[^\]]*\b(ERROR|WARN)\b[^\]]*\]\s*(.*)$/
  const { log } = await render(page("<p>x</p>", "<style>p { colr: red }</style>"));
  assert.match(log.split("\n")[0], /^\[[^\]]*\b(ERROR|WARN)\b[^\]]*\]\s*.+$/);
});

// Needs the network: the font files come from jsDelivr (skipped when they cannot be fetched).
test("a Google font is embedded with its regular, bold, italic and bold italic faces", needsWasm, async (t) => {
  const { embed } = require("../public/google-fonts.js");
  const source = page('<p>Regular <b>bold</b> <i>italic</i> <b><i>both</i></b></p>', '<style>body { font-family: "Lato", sans-serif; }</style>');
  const { html, warnings } = await embed(source);
  if (warnings.length) return t.skip(`Google Fonts are not reachable: ${warnings[0]}`);
  const { pdf, error } = await render(html);
  assert.equal(error, undefined);
  const text = pdfText(pdf);
  for (const face of ["Lato-Regular", "Lato-Bold", "Lato-Italic", "Lato-BoldItalic"]) assert.match(text, new RegExp(`BaseFont\\s*/[A-Z]+\\+${face}\\b`));
});

test("the rules of a style group reach the renderer, also for the :is() selector of the environments", needsWasm, async () => {
  const styles = require("../public/styles.js");
  const markdown = require("../public/markdown.js");
  require("../public/templates/blocks.js");
  const template = `/* @settings
name: Theorems
id: env
use: text-style
selector: ":is(.theorem, .lemma), :is(.theorem, .lemma) :is(p, li)"
*/
body { font-family: "TeX Gyre Termes", serif; }
${globalThis.HELIUM_BLOCKS_CSS}`;
  const html = (values) =>
    styles.buildDocument(markdown.render("::: {.theorem}\nA claim.\n:::\n"), template, values, "t", "en");
  const fonts = async (values) => {
    const { pdf, error, log } = await render(html(values));
    assert.equal(error, undefined);
    assert.equal(log, "");
    return pdfText(pdf);
  };
  const plain = await fonts({});
  assert.match(plain, /TeXGyreTermes-Italic/, "theorems are italic by default");
  assert.doesNotMatch(plain, /TeXGyreCursor/);
  const changed = await fonts({ "env-style": "normal", "env-font": '"TeX Gyre Cursor", monospace' });
  assert.match(changed, /TeXGyreCursor-Regular/, "the group's font applies to the paragraph of the environment");
  assert.doesNotMatch(changed, /TeXGyreTermes-Italic/, "and its style replaces the italic of the environment");
});

test("word spacing, justification and a font from the group change the layout", needsWasm, async () => {
  const styles = require("../public/styles.js");
  const body = `<p>${"Internationalization of electroencephalographic instrumentation notwithstanding. ".repeat(30)}</p>`;
  const make = (values) => render(styles.buildDocument(body, "/* @settings\nname: Body\nid: body\nuse: text-style\nselector: body\n*/", values, "t", "en"));
  const base = await make({});
  for (const values of [{ "body-align": "justify" }, { "body-word-spacing": 0.5 }, { "body-letter-spacing": 0.1 }, { "body-hyphens": "auto" }, { "body-line-height": 2 }]) {
    const result = await make(values);
    assert.equal(result.error, undefined);
    assert.equal(result.log, "", JSON.stringify(values));
    assert.notDeepEqual(Buffer.from(result.pdf), Buffer.from(base.pdf), `${JSON.stringify(values)} has an effect`);
  }
});

// The text of the pages as the engine laid it out, generated numbers and labels included
async function textOf(source, templateId, styleValues = {}, files = new Map()) {
  await renderer();
  const { CpuViewer } = await import(pathToFileURL(path.join(pkg, "umbruch_wasm.js")).href);
  require("../public/default-template.js");
  for (const name of ["letter", "article", "report", "book", "slides", "sheet", "blank"]) require(`../public/templates/${name}.js`);
  const { css, html: templateHtml } = globalThis.HELIUM_TEMPLATES.find(({ id }) => id === templateId);
  const { html } = await require("../public/pipeline.js").build({ source, name: "t", template: css, templateHtml, styleValues, files }, { citationLoaders: require("../scripts/helium.js").citationLoaders });
  const viewer = new CpuViewer();
  const pages = viewer.load(html);
  const runs = Array.from({ length: pages }, (_, i) => viewer.text(i)).flat();
  viewer.free();
  return runs.map(({ words }) => words.map(([word]) => word).join("")).join(" ").replace(/\s+/g, " ").replace(/ (?=[.,])/g, "");
}
const SECTIONS = "---\ntitle: T\n---\n\n# Aa {#sec-a}\n\n## Bb {#sec-b}\n\n### Cc {#sec-c}\n\n# Dd\n\n## Ee {#sec-e}\n\nSee @sec-a, @sec-b, @sec-c, @sec-e.\n";

test("sections are numbered from 1 in every section, and references show the same numbers", needsWasm, async () => {
  for (const id of ["default", "article", "report"]) {
    const text = await textOf(SECTIONS, id, { numbered: true });
    for (const heading of [/\b1\.? Aa/, /1\.1 Bb/, /1\.1\.1 Cc/, /\b2\.? Dd/, /2\.1 Ee/]) assert.match(text, heading, id);
    assert.match(text, /See Section 1, Section 1\.1, Section 1\.1\.1, Section 2\.1\./, id);
  }
});

test("a reference shows the title of a section that has no number on the page", needsWasm, async () => {
  for (const id of ["default", "article", "report", "letter"]) {
    const text = await textOf(SECTIONS, id, { numbered: false });
    assert.match(text, /See Section “Aa”, Section “Bb”, Section “Cc”, Section “Ee”\./, id);
    assert.doesNotMatch(text, /\d/, id);
  }
});

test("the labels are in the language of the document, and English where it is unknown", needsWasm, async () => {
  const source = (lang) => `---\ntitle: T\nabstract: X\nlang: ${lang}\n---\n\n::: {.theorem #thm-a title="G"}\nY\n:::\n\n::: proof\nZ\n:::\n\n@thm-a\n`;
  for (const [lang, pattern] of Object.entries({
    "de-AT": /Zusammenfassung\. .*Satz 1 \(G\)\. .*Beweis\. .*Satz 1/,
    fr: /Résumé\. .*Théorème 1 \(G\)\. .*Démonstration\. .*Théorème 1/,
    sv: /Abstract\. .*Theorem 1 \(G\)\. .*Proof\. .*Theorem 1/,
  })) assert.match(await textOf(source(lang), "article"), pattern, lang);
});

test("a section with the class unnumbered has no number and does not count", needsWasm, async () => {
  const text = await textOf("---\ntitle: T\n---\n\n# Preface {#sec-p .unnumbered}\n\n# Aa {#sec-a}\n\nSee @sec-p and @sec-a.\n", "report");
  assert.match(text, /T Preface 1 Aa See Section “Preface” and Section 1\./);
});

test("slides: one for every section, for a line --- and for a divider", needsWasm, async () => {
  require("../public/templates/slides.js");
  const { css, html: templateHtml } = globalThis.HELIUM_TEMPLATES.find(({ id }) => id === "slides");
  const pages = async (source, styleValues = {}) => {
    const { html } = await require("../public/pipeline.js").build({ source, name: "t", template: css, templateHtml, styleValues });
    const { pdf, pages: count, log } = await render(html);
    assert.equal(log, "");
    const boxes = [...pdfText(pdf).matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
    return { count, ratios: new Set(boxes.map(([, w, h]) => (w / h).toFixed(2))) };
  };
  const talk = "---\ntitle: T\n---\n\n# A\n\na\n\n## a sub\n\n---\n\nb\n\n# Part {.section}\n\n# C\n\nc\n";
  assert.deepEqual(await pages(talk), { count: 5, ratios: new Set(["1.78"]) });
  assert.deepEqual(await pages(talk, { "slide-format": "128mm 96mm" }), { count: 5, ratios: new Set(["1.33"]) });
  assert.equal((await pages("## A\n\na\n")).count, 1, "no empty page before the first slide");
});

test("a problem sheet: exercises count on their own, and one option shows the solutions", needsWasm, async () => {
  const source = "---\ntitle: T\ndue: D\nlang: de\n---\n\n::: theorem\nA\n:::\n\n::: {.exercise #exr-a title=\"Eins\" points=4}\n1. X\n2. Y\n:::\n\n::: solution\nGeheim\n:::\n\n::: {.exercise points=1}\nSiehe @exr-a.\n:::\n";
  const sheet = await textOf(source, "sheet");
  assert.match(sheet, /Abgabe: D/);
  assert.match(sheet, /Aufgabe 1\. Eins/);
  assert.match(sheet, /4 Punkte/);
  assert.match(sheet, /1 Punkt(?!e)/);
  assert.match(sheet, /Aufgabe 2 .*Siehe Aufgabe 1\./);
  assert.doesNotMatch(sheet, /Geheim|Lösung/);
  assert.match(await textOf(source, "sheet", { solutions: true }), /Lösung\. Geheim/);
  assert.match(await textOf(source, "article"), /Lösung\. Geheim/);
});

const CHAPTERS = "---\ntitle: T\n---\n\n# Pre {.unnumbered}\n\n# Aa {#sec-a}\n\n## Bb\n\n$$ x $$ {#eq-x}\n\n# Cc\n\n$$ y $$ {#eq-y}\n\n::: {.theorem #thm-y}\nY\n:::\n\nSee @sec-a, @eq-x, @eq-y, @thm-y.\n";

test("a book has a table of contents and numbers by chapter", needsWasm, async () => {
  const text = await textOf(CHAPTERS, "book");
  assert.match(text, /Contents Pre .*1 1 Aa .*3 1\.1 Bb .*3 2 Cc .*5 /, "the pages of the text begin with 1, and chapters are on right pages");
  assert.match(text, /Chapter 1 Aa/);
  assert.match(text, /Theorem 2\.1/);
  assert.match(text, /See Chapter 1, \(1\.1\), \(2\.1\), Theorem 2\.1\./);
  assert.match(await textOf(CHAPTERS, "book", { "two-sided": false }), /Contents Pre .*1 1 Aa .*2 1\.1 Bb .*2 2 Cc .*3 /);
  assert.match(await textOf(CHAPTERS, "book", { "chapter-numbers": false }), /See Chapter 1, \(1\), \(2\), Theorem 1\./);
  assert.doesNotMatch(await textOf(CHAPTERS, "book", { contents: false }), /Contents/);
});

test("the report has a table of contents if the option is on", needsWasm, async () => {
  assert.doesNotMatch(await textOf(CHAPTERS, "report"), /Contents/);
  assert.match(await textOf(CHAPTERS, "report", { contents: true }), /Contents Pre .*1 Aa .*1\.1 Bb/);
});

const APPENDICES = "---\ntitle: T\n---\n\n# Aa\n\nSee @sec-b, @sec-c, @eq-x, @thm-x, @sec-d.\n\n# Bb {.appendix #sec-b}\n\n# Cc {.appendix}\n\n## Sub {#sec-c}\n\n$$ x $$ {#eq-x}\n\n::: {.theorem #thm-x}\nX\n:::\n\n# Dd {#sec-d}\n";

test("appendices have letters, in headings, references, numbers and the table of contents", needsWasm, async () => {
  const book = await textOf(APPENDICES, "book");
  assert.match(book, /Contents 1 Aa .*1 A Bb .*3 B Cc .*5 B\.1 Sub .*5 2 Dd .*7 /);
  assert.match(book, /See Appendix A, Appendix B\.1, \(B\.1\), Theorem B\.1, Chapter 2\./);
  assert.match(book, /Appendix B Cc B\.1 Sub/);
  assert.match(book, /Chapter 2 Dd/);
  const german = await textOf(APPENDICES.replace("title: T", "title: T\nlang: de"), "book");
  assert.match(german, /See Anhang A, Anhang B\.1, /);
  const report = await textOf(APPENDICES, "report", { contents: true });
  assert.match(report, /A Bb .*B Cc .*B\.1 Sub .*2 Dd/);
  assert.match(report, /See Appendix A, Appendix B\.1, \(1\), Theorem 1, Section 2\./);
  assert.match(await textOf(APPENDICES, "article", { numbered: true }), /A\. Bb B\. Cc B\.1 Sub/);
});

const BIBLIOGRAPHY = new Map([["assets/r.bib", { contents: Buffer.from("@book{doe, author = {Doe, Jane}, title = {Reading}, year = {2024}}").toString("base64") }]]);
const CITING = "---\ntitle: T\nbibliography: assets/r.bib\n---\n\n# Aa\n\nText [@doe].\n\n# Bb\n\nMore.\n\n";

test("the heading of the bibliography has no number", needsWasm, async () => {
  for (const id of ["default", "article", "report", "slides"]) {
    const text = await textOf(CITING, id, { numbered: true }, BIBLIOGRAPHY);
    assert.match(text, /2\.? Bb More\./, id);
    assert.match(text, /[^\d.] References Doe, J|More\. References Doe, J/, id);
    assert.doesNotMatch(text, /\d\.? References/, id);
  }
});

test("a block with the id refs puts the bibliography before an appendix, with the author's heading", needsWasm, async () => {
  const source = `${CITING}# Works {.unnumbered}\n\n::: {#refs}\n:::\n\n# Cc {.appendix}\n\nEnd.\n`;
  for (const id of ["article", "report"]) {
    const text = await textOf(source, id, { numbered: true }, BIBLIOGRAPHY);
    assert.match(text, /More\..* Works Doe, J.* Reading.* A\.? Cc End\./, id);
    assert.doesNotMatch(text, /References|\d\.? Works/, id);
  }
  const numbered = await textOf(source.replace(" {.unnumbered}", ""), "article", { numbered: true }, BIBLIOGRAPHY);
  assert.match(numbered, /3\. Works Doe/, "it is an ordinary section, so it can have a number");
  assert.match(await textOf(source, "book", {}, BIBLIOGRAPHY), /Contents 1 Aa .* 2 Bb .* Works .* A Cc .*Works Doe, J.*Appendix A Cc End\./);
});

test("a word on the page leads to its place in the source, and back", needsWasm, async () => {
  await renderer();
  const { CpuViewer } = await import(pathToFileURL(path.join(pkg, "umbruch_wasm.js")).href);
  const sync = require("../public/source-sync.js");
  const { lines } = require("../public/text-layer.js");
  const long = "The first line of a text that goes on until it needs an incomprehensibilities of hyphenation, and then the first word again. ".repeat(6);
  const source = `---\ntitle: On waves\nauthor: Ada Example\n---\n\n# Intro\n\n${long}\n\nThe energy $E = mc^2$ of the wave[^n] is the energy of the field, see @eq-w.\n\n$$ \\omega = c k $$ {#eq-w}\n\n- one wave\n- two **waves**\n\n[^n]: Only a note on the medium.\n`;
  const { css, html: templateHtml } = globalThis.HELIUM_TEMPLATES.find(({ id }) => id === "article");
  const { html } = await require("../public/pipeline.js").build({ source, name: "t", template: css, templateHtml, styleValues: {} }, { sourceLines: true });
  const viewer = new CpuViewer();
  const pages = viewer.load(html);
  const blocks = sync.sourceBlocks(viewer.query("[data-src-line]", ["data-src-line", "data-src-end"], false));
  const all = Array.from({ length: pages }, (_, i) => sync.pageWords(lines(viewer.text(i)), i));
  viewer.free();
  const layout = { source, blocks, pages, wordsOf: async (page) => all[page] };
  const from = async (word) => {
    const found = await sync.toSource({ ...layout, page: word.page, x: word.x + word.width / 2, y: word.y + word.height / 2 });
    return found && { at: found.from, text: source.slice(found.from, found.to) };
  };
  const words = (key) => all.flat().filter((word) => word.key === key);
  const places = (text) => [...source.matchAll(new RegExp(text, "g"))].map((m) => m.index);

  const energies = await Promise.all(words("energy").map(from));
  assert.deepEqual(energies.map(({ at }) => at), places("energy"), "the same word twice in a sentence");
  assert.deepEqual((await Promise.all(words("first").map(from))).map(({ at }) => at), places("first"), "and often in a paragraph");
  assert.equal(words("incomprehensibilities").length, 6, "a hyphenated word is one word");
  assert.equal((await from(words("waves")[0])).at, source.indexOf("waves"), "the title is in the front matter");
  assert.equal((await from(words("ada")[0])).text, "Ada");
  assert.equal((await from(words("medium")[0])).text, "medium", "a note");
  assert.equal((await from(words("two")[0])).text, "two");
  const [inline, display] = await Promise.all(words("$").map(from));
  assert.equal(inline.text, "$E = mc^2$");
  assert.match(display.text, /omega/);

  for (const text of ["energy of the field", "Example", "medium", "waves\\*\\*"]) {
    const [at] = places(text);
    const word = await sync.toPage({ ...layout, at });
    assert.equal(word.key, text.match(/\w+/)[0].toLowerCase());
    assert.equal((await from(word)).at, at, text);
  }
  assert.equal(await sync.toSource({ ...layout, page: 0, x: 2, y: 2 }), null, "nothing in the margin");

  const { moved } = sync; // the text was edited after the layout
  assert.equal(moved("one two three", "one 2 and three", 1), 1);
  assert.equal(moved("one two three", "one 2 and three", 8), 10);
  assert.equal(moved("ab cd ef", "ab ef", 4), 3, "what is gone: where it was");
});
