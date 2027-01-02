// The parts of worker/ that do not depend on Cloudflare: what is loaded for a document, and what is not.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { library } = require("./library-helpers.js");
const file = (name) => fs.readFileSync(path.join(__dirname, "../public", name), "utf8");
const csl = Object.fromEntries(["csl/author-date.csl", "csl/locales-en-US.xml", "csl/locales.json"].map((name) => [name, file(name)]));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const pngUri = `data:image/png;base64,${png.toString("base64")}`;
const bytes = (text) => new TextEncoder().encode(text);

// a web of { url: [body, type] or a function }
function web(pages) {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    const page = pages[url];
    if (typeof page === "function") return page();
    return page ? new Response(page[0], { headers: { "content-type": page[1] } }) : new Response("no", { status: 404 });
  };
  return { asked, fetch };
}
const redirect = (location) => () => new Response(null, { status: 302, headers: { location } });
const modules = async () => ({ ...(await import("../worker/src/fetcher.js")), ...(await import("../worker/src/resources.js")), ...(await import("../worker/src/convert.js")) });

test("pdf api: images, fonts and style sheets are put into the document, and the rest stays as it was", async () => {
  const { createFetcher, embed } = await modules();
  const { asked, fetch } = web({
    "https://a.example.org/css/f.css": ["@font-face { font-family: X; src: url(x.eot); src: url('x.eot?#iefix'), url(\"../x.woff2\"), url(x.ttf) } b{background:url(/i.png)}", "text/css"],
    "https://a.example.org/x.woff2": ["wOF2....", "font/woff2"],
    "https://a.example.org/i.png": [png, "image/png"],
  });
  const source = `<!doctype html><TITLE>é & "</title><!-- <img src="https://a.example.org/no.png"> -->
<link rel="stylesheet" media=print href=https://a.example.org/css/f.css>
<style>/* url(https://a.example.org/no.png) */ p { background: url( "https://a.example.org/i.png" ) } #x { content: "url(https://a.example.org/no.png)" }</style>
<p style='background: url("//a.example.org/i.png")'>x<img alt=a src=logo.png><img src="data:,"><img src=none.png><svg><image xlink:href="./logo.png"/><use href="#x"/></svg><i id=x></i>`;
  const { html, problems } = await embed(source, { files: new Map([["logo.png", png]]), load: createFetcher({ fetch }) });
  assert.deepEqual(problems, [{ code: "file_missing", severity: "error", message: "none.png: it was not sent with the document", resource: "none.png" }]);
  assert.deepEqual(asked.toSorted(), ["https://a.example.org/css/f.css", "https://a.example.org/i.png", "https://a.example.org/x.woff2"], "each once, and one source of the font");
  assert.equal(html, `<!doctype html><TITLE>é & "</title><!-- <img src="https://a.example.org/no.png"> -->
<style media="print">@font-face { font-family: X; src: url(x.eot); src: url('x.eot?#iefix'), url(data:font/woff2;base64,${btoa("wOF2....")}), url(x.ttf) } b{background:url(${pngUri})}</style>
<style>/* url(https://a.example.org/no.png) */ p { background: url(${pngUri}) } #x { content: "url(https://a.example.org/no.png)" }</style>
<p style="background: url(${pngUri})">x<img alt=a src="${pngUri}"><img src="data:,"><img src=none.png><svg><image xlink:href="${pngUri}"/><use href="#x"/></svg><i id=x></i>`);
});

test("pdf api: what is not fetched", async () => {
  const { createFetcher, LIMITS, refusal } = await modules();
  for (const url of ["http://a.example.org/", "https://a:b@a.example.org/", "https://a.example.org:8443/", "https://127.0.0.1/", "https://0x7f.1/", "https://2130706433/", "https://[::1]/", "https://localhost/", "https://db.internal/", "https://intranet/", "https://printer.local./", "file:///etc/passwd", "https://pdf.umbruch.dev/"]) {
    assert.ok(refusal(new URL(url), ["pdf.umbruch.dev"]), url);
  }
  assert.equal(refusal(new URL("https://a.example.org/x")), undefined);

  const { asked, fetch } = web({
    "https://a.example.org/in": redirect("https://127.0.0.1/secret"),
    "https://a.example.org/loop": redirect("/loop"),
    "https://a.example.org/ok": redirect("/i.png"),
    "https://a.example.org/i.png": [png, "image/png"],
    "https://a.example.org/page": ["<html>", "image/png"],
    "https://a.example.org/big": [Buffer.concat([png, Buffer.alloc(LIMITS.fileBytes)]), "image/png"],
    "https://a.example.org/slow": () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("", "TimeoutError")), 5)),
  });
  const load = createFetcher({ fetch });
  assert.equal((await load("https://a.example.org/ok", "image")).type, "image/png");
  await assert.rejects(load("https://a.example.org/in", "image"), /only public host names/);
  assert.ok(!asked.some((url) => url.includes("127.0.0.1")), "a redirect is checked before it is followed");
  await assert.rejects(load("https://a.example.org/loop", "image"), /too many redirects/);
  await assert.rejects(load("https://a.example.org/page", "image"), /not an image/);
  await assert.rejects(load("https://a.example.org/i.png", "style"), /not a style sheet/);
  await assert.rejects(load("https://a.example.org/big", "image"), /larger than 5 MB/);
  await assert.rejects(load("https://a.example.org/slow", "image"), /no answer/);
  await assert.rejects(load("https://a.example.org/none", "image"), /answered 404/);

  // a server that is busy is asked again, and one that says no is not
  let busy = 2;
  const later = web({
    "https://a.example.org/busy": () => (busy-- > 0 ? new Response("", { status: 503 }) : new Response(png)),
    "https://a.example.org/down": () => Promise.reject(new TypeError("fetch failed")),
    "https://a.example.org/cut": () => new Response(png, { headers: { "content-length": String(png.length + 5) } }),
  });
  const again = createFetcher({ fetch: later.fetch, limits: { ...LIMITS, pauses: [0, 0] } });
  assert.equal((await again("https://a.example.org/busy", "image")).type, "image/png");
  await assert.rejects(again("https://a.example.org/down", "image"), { code: "fetch_failed", retryable: true });
  await assert.rejects(again("https://a.example.org/cut", "image"), { message: /incomplete/, retryable: true });
  await assert.rejects(again("https://a.example.org/none", "image"), { code: "fetch_failed", retryable: false });
  assert.equal(later.asked.length, 3 + 3 + 3 + 1);
  await assert.rejects(createFetcher({ fetch: later.fetch, network: false })("https://a.example.org/busy", "image"), { code: "network_off" });
  assert.equal(later.asked.length, 10);

  const few = createFetcher({ fetch, limits: { ...LIMITS, files: 1 } });
  await few("https://a.example.org/i.png", "image");
  await few("https://a.example.org/i.png", "image");
  await assert.rejects(few("https://a.example.org/ok", "image"), /1 files at most/);
  const small = createFetcher({ fetch, limits: { ...LIMITS, totalBytes: png.length + 1 } });
  await small("https://a.example.org/i.png", "image");
  await assert.rejects(small("https://a.example.org/ok", "image"), /together/);
});

test("pdf api: Markdown with the files of a project", async () => {
  const { BadRequest, convert, createFetcher } = await modules();
  const { asked, fetch } = web({});
  const run = (files, options) => convert("markdown", new Map(Object.entries(files).map(([name, text]) => [name, typeof text === "string" ? bytes(text) : text])), { load: createFetcher({ fetch }), csl, styles: library.files, ...options });
  const { html, problems } = await run({
    "main.md": "---\ntitle: Waves\nbibliography: assets/a.bib\n---\n\n![A dot](assets/i.png)\n\nAs in [@ada].\n\n```python\nreturn 1\n```\n",
    "assets/a.bib": "@article{ada, title={On X}, author={Ada B}, year=2001, journal={J}}",
    "assets/i.png": png,
    "custom.css": "p { color: green }",
  });
  assert.deepEqual([problems, asked], [[], []]);
  assert.match(html, /<h1[^>]*>Waves<\/h1>/);
  assert.match(html.replace(/<[^>]*>/g, ""), /As in \(B, 2001\)/);
  assert.ok(html.includes(pngUri) && html.includes("p { color: green }"));

  const lato = await run({ "main.md": "x", "custom.css": 'body { font-family: "Lato", serif }' });
  assert.ok(asked.length && asked.every((url) => url.startsWith("https://cdn.jsdelivr.net/gh/google/fonts@")));
  assert.match(lato.problems[0].message, /Lato-Regular\.ttf: the server answered 404/);

  assert.match((await run({ "main.md": "# x" }, { style: "slides" })).html, /--slide-format/);
  const own = { "main.md": "x", "custom.css": '@import "thesis.css";\np { color: green }', "thesis.css": '@import "article.css";\np { color: blue }' };
  const thesis = await run(own);
  assert.deepEqual(thesis.problems, []);
  assert.match(thesis.html, /--columns[^]*p \{ color: blue \}[^]*p \{ color: green \}/);
  const other = await run(own, { style: "slides" });
  assert.match(other.html, /--slide-format[^]*p \{ color: green \}/, "the option changes only the @import");
  assert.match((await run({ "main.md": "x", "custom.css": '@import "no.css";' })).problems[0].message, /no\.css.*there is no such file/);
  await assert.rejects(run({ "main.md": "x", "settings.json": "{" }), /settings\.json is not valid JSON/);
  await assert.rejects(run({ "custom.css": "x" }), /there is no main\.md/);
  await assert.rejects(run({ "main.md": Buffer.from([255, 254]) }), /not UTF-8/);
});
