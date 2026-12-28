// What the PDF API says about documents of which something is missing, with the engine that is deployed: umbruch reports
// losses in words, and problems.js has to know them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const pkg = path.join(__dirname, "../worker/src/pkg");
// (the workflow of the Worker sets PDF_ENGINE, so that the tests cannot be left out there)
const skip = fs.existsSync(path.join(pkg, "umbruch_wasm_bg.wasm")) || process.env.PDF_ENGINE ? false : "worker/src/pkg has no engine (see .github/workflows/worker.yml)";

const publicFile = (name) => fs.readFileSync(path.join(__dirname, "../public", name), "utf8");
const csl = Object.fromEntries(["csl/author-date.csl", "csl/locales-en-US.xml", "csl/locales.json"].map((name) => [name, publicFile(name)]));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const web = async (url) => (url.endsWith("/ok.png") ? new Response(png) : url.endsWith("/busy.png") ? new Response("", { status: 503 }) : new Response("", { status: 404 }));

let server;
async function check(kind, main, files = {}, options = {}) {
  const { convert } = await import("../worker/src/convert.js");
  const { createFetcher, LIMITS } = await import("../worker/src/fetcher.js");
  const { engineProblems, unique } = await import("../worker/src/problems.js");
  const { overflow } = await import("../worker/src/overflow.js");
  if (!server) {
    const engine = await import("../worker/src/pkg/umbruch_wasm.js");
    await engine.default({ module_or_path: fs.readFileSync(path.join(pkg, "umbruch_wasm_bg.wasm")) });
    server = new engine.Server();
  }
  const sent = Object.entries({ [kind === "html" ? "index.html" : "main.md"]: main, ...files });
  const converted = await convert(kind, new Map(sent.map(([name, value]) => [name, typeof value === "string" ? new TextEncoder().encode(value) : value])), {
    csl,
    load: createFetcher({ fetch: web, limits: { ...LIMITS, pauses: [0, 0] }, network: options.network }),
    template: options.template,
  });
  const [{ warnings, pages, page_size_pt: pageSize }] = server.render(converted.html);
  const problems = unique([...converted.problems, ...engineProblems(warnings.join("\n"), converted), ...overflow(server, converted.html, { kind, pageSize })]);
  const of = (severity) => problems.filter((each) => each.severity === severity);
  return { problems, pages, errors: of("error").map(({ code, resource }) => (resource === undefined ? code : `${code} ${resource}`)), warnings: of("warning").map(({ code }) => code) };
}
const html = (body) => `<!doctype html><html lang="en"><title>t</title>${body}`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40">${body}</svg>`;
const web404 = "https://a.example.org/no";

const CASES = {
  "a missing file": [`<img alt=a src=no.png>`, ["file_missing no.png"]],
  "a missing file in CSS": [`<style>p { background: url("img/no.png") }</style><p>x`, ["file_missing img/no.png"]],
  "a missing style sheet": [`<link rel=stylesheet href=no.css><p>x`, ["file_missing no.css"]],
  "an image of the web": [`<img alt=a src="${web404}">`, [`fetch_failed ${web404}`]],
  "an address in a variable": [`<style>p { --b: url(${web404}); background: var(--b) }</style><p>x`, [`fetch_failed ${web404}`]],
  "an http: address": [`<img alt=a src="http://a.example.org/ok.png">`, ["fetch_refused http://a.example.org/ok.png"]],
  "a damaged image": [`<img alt=a src=a.png>`, ["invalid_resource a.png"], { "a.png": png.subarray(0, 40) }],
  "a file that is no image": [`<img alt=a src=a.png>`, ["invalid_resource a.png"], { "a.png": "hello" }],
  "a damaged SVG file": [`<img alt=a src=a.svg>`, ["invalid_resource a.svg"], { "a.svg": "<svg xmlns='http://www.w3.org/2000/svg'><rect" }],
  "an SVG file with an image of the web": [`<img alt=a src=a.svg>`, [`invalid_resource ${web404}`], { "a.svg": svg(`<image href="${web404}" width="9" height="9"/>`) }],
  "HTML in an SVG file": [`<img alt=a src=a.svg>`, ["not_supported"], { "a.svg": svg(`<foreignObject width="90" height="20"><p xmlns="http://www.w3.org/1999/xhtml">x</p></foreignObject>`) }],
  "<use> of another file": [`<img alt=a src=a.svg>`, ["not_supported o.svg#a"], { "a.svg": svg(`<use href="o.svg#a"/>`) }],
  "<use> of nothing": [svg(`<use href="#a"/>`), ["file_missing #a"]],
  "only a srcset": [`<img alt=a srcset="a.png 2x">`, ["not_supported"]],
  "an image that a script would load": [`<img alt=a data-src=a.png>`, ["not_supported"]],
  "an empty address": [`<img alt=a src="">`, ["invalid_resource"]],
  "image-set()": [`<style>p { background: image-set("a.png" 1x) }</style><p>x`, ["not_supported"]],
  "a script": [`<p id=a></p><script>a.textContent = "5"</script><script type="application/json">{}</script>`, ["not_supported"]],
  "a frame": [`<iframe src="${web404}"></iframe>`, [`invalid_resource ${web404}`]],
  "a PDF as an object": [`<object type="application/pdf" data="a.pdf"></object>`, ["invalid_resource a.pdf"], { "a.pdf": "%PDF-1.7" }],
  "@import": [`<style>@import url(${web404}); p { color: red }</style><p>x`, [`not_supported ${web404}`]],
  "a font that is not there": [`<style>@font-face { font-family: Q; src: url(q.woff2) } p { font-family: Q }</style><p>x`, ["file_missing q.woff2"]],
  "a font that is not there, twice": [`<style>@font-face { font-family: Q; src: url(q.woff2), url(${web404}) }</style><p>x`, ["file_missing q.woff2", `fetch_failed ${web404}`]],
  "a damaged font": [`<style>@font-face { font-family: Q; src: url(q.ttf) } p { font-family: Q }</style><p>x`, ["invalid_resource q.ttf"], { "q.ttf": Buffer.from("\0\x01\0\0broken", "latin1") }],
  "characters without a glyph": [`<p>漢字`, ["missing_character"]],
  "a character without a glyph in an SVG": [svg(`<text y="20">漢</text>`), ["missing_character"]],
  "a table that is wider than the page": [`<table><tr><td style="white-space: nowrap">${"wide ".repeat(60)}</table>`, ["content_overflow"]],
  "a long word": [`<p>${"x".repeat(200)}`, ["content_overflow"]],
  "a long word from right to left": [`<p dir="rtl">${"\u05d0".repeat(200)}`, ["content_overflow"]],
  "a wide formula": [`<math display="block"><mtext>${"x".repeat(200)}</mtext></math>`, ["content_overflow"]],
  "a box that is taller than the page": [`<div style="height: 3000px; break-inside: avoid; overflow: hidden"><p>x</div>`, ["content_cut_off"]],
};

test("pdf api: everything that is missing is an error", { skip }, async (t) => {
  for (const [name, [body, expected, files]] of Object.entries(CASES)) {
    await t.test(name, async () => {
      const { errors, problems } = await check("html", html(body), files);
      assert.deepEqual(errors, expected, JSON.stringify(problems, null, 1));
      assert.ok(!JSON.stringify(problems).includes("base64,"), "what the document has is named, not the data");
    });
  }
});

test("pdf api: what is only a warning, and what is fine", { skip }, async () => {
  const body = `<style>p { text-shadow: 1px 1px red }</style><p>x<a href="#no">y</a><a href="#top">z</a><picture><source srcset="${web404}"><img alt=a src="https://a.example.org/ok.png"></picture>`;
  const some = await check("html", html(body), { "logo.png": png });
  assert.deepEqual([some.errors, some.warnings.sort()], [[], ["dead_link", "render_warning", "unsupported_css", "unused_file"]]);

  // over the edge on purpose, not on the page, or on a page of another size
  const wide = '<table><tr><td style="white-space: nowrap">wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide</table>';
  const beside = `<style>@page { size: 100mm 100mm } @page wide { size: 200mm 100mm }</style><img alt=a style="margin-left: -50mm; width: 200mm; height: 10mm" src=a.png>
    <p style="position: absolute; left: -9999px">x</p><p style="text-indent: -9999px">y</p><div style="page: wide">${wide}</div>`;
  assert.deepEqual((await check("html", html(beside), { "a.png": png })).problems, []);
  assert.deepEqual((await check("html", html(beside.replace("page: wide", "")), { "a.png": png })).errors, ["content_overflow"]);

  const font = fs.readFileSync(path.join(__dirname, "../node_modules/temml/dist/Temml.woff2"));
  const good = html(`<style>@font-face { font-family: Q; src: url(q.eot); src: url("q.eot?#x") format("eot"), url(q.woff2), url(q.ttf) } p { font-family: Q }</style>
    <p>x<img alt=a src="./img/a%20b.png"><img alt="" src="data:image/png;base64,${png.toString("base64")}"><a href="#%C3%BC">ü</a><i id="ü">x</i>${svg(`<defs><g id="g"/></defs><use href="#g"/>`).replace("<svg", '<svg role="img" aria-label="a"')}`);
  assert.deepEqual((await check("html", good, { "q.woff2": font, "img/a b.png": png })).problems, []);
  const second = await check("html", good.replace("url(q.woff2)", "url(none.woff2), url(q.woff2)"), { "q.woff2": font, "img/a b.png": png });
  assert.deepEqual([second.errors, second.warnings], [[], ["file_missing"]], "the next source of a font does");
});

test("pdf api: without the network nothing is asked", { skip }, async () => {
  const sent = await check("html", html(`<a href="https://a.example.org/">x</a><img alt=a src=a.png>`), { "a.png": png }, { network: false });
  assert.deepEqual(sent.problems, []);
  const { errors } = await check("html", html(`<img alt=a src="https://a.example.org/ok.png">`), {}, { network: false });
  assert.deepEqual(errors, ["network_off https://a.example.org/ok.png"]);
  const lato = await check("markdown", "x", { "custom.css": 'body { font-family: "Lato" }' }, { network: false });
  assert.ok(lato.errors.length === 4 && lato.errors.every((error) => error.startsWith("network_off https://cdn.jsdelivr.net/")));
  const german = await check("markdown", "---\nlang: de\nbibliography: assets/a.bib\n---\n\n[@a]", { "assets/a.bib": "@article{a, title={X}, author={B, C}, year=2001}" }, { network: false });
  assert.match(german.errors.join(), /^network_off .*locales-de/);
});

test("pdf api: Markdown", { skip }, async () => {
  const bib = "@article{a, title={X}, author={B, C}, year=2001, journal={J}}";
  const bad = await check("markdown", "---\ntilte: Hi\nbibliography: assets/a.bib\n---\n\n![a](assets/no.png) ![b](https://a.example.org/busy.png)\n\nSee @fig-no and $\\foo{x}$ [@nobody]", { "assets/a.bib": bib, "assets/b.bib": bib });
  assert.deepEqual(bad.errors.sort(), ["document_error", "document_error", "document_error", "fetch_failed https://a.example.org/busy.png", "file_missing assets/no.png"]);
  assert.deepEqual(bad.warnings.sort(), ["unknown_field", "unused_file"]);
  assert.ok(bad.problems.find(({ code }) => code === "fetch_failed").retryable);
  assert.deepEqual((await check("markdown", "---\nbibliography: assets/no.bib\n---\n\nx")).errors, ["file_missing assets/no.bib"]);
  assert.ok((await check("markdown", "---\ntitle: [a\n---\n\nx")).errors.includes("document_error"));

  for (const { id, example, files = {} } of globalThis.HELIUM_TEMPLATES) {
    const { problems } = await check("markdown", example ?? "# A\n\nText", files, { template: id });
    assert.deepEqual(problems, [], `the example of ${id}`);
  }
});
