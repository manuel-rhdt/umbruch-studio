const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const assets = require("../public/workspace-assets.js");
const workspace = require("../public/workspace.js");
const markdown = require("../public/markdown.js");

test("a workspace attachment keeps binary bytes and its Git blob identity", async () => {
  const bytes = Buffer.from([255, 128, 10, 0]);
  const file = await assets.asset("assets/Figure (1) #a.png", bytes);
  const expected = crypto.createHash("sha1").update("blob 4\0").update(bytes).digest("hex");
  assert.equal(file.sha, expected);
  assert.equal(file.contents, bytes.toString("base64"));
  assert.deepEqual(assets.decode(file.contents), new Uint8Array(bytes));
  assert.equal(assets.href(file.path), "assets/Figure%20%281%29%20%23a.png");
  await assert.rejects(assets.asset("assets/../file.png", bytes), /Invalid workspace file path/);
});

test("Markdown resolves an attached image without changing its alt text or external image URLs", () => {
  const path = "assets/Nürnberg #1.png";
  const contents = "AAAA";
  const files = new Map([[path, { contents }]]);
  const source = `![A figure](${assets.href(path)}) ![Remote](https://example.test/remote.png)`;
  const { html } = markdown.renderDocument(source, { resolveImage: (src) => assets.imageUrl(src, files) });
  assert.match(html, /src="data:image\/png;base64,AAAA" alt="A figure"/);
  assert.match(html, /src="https:\/\/example.test\/remote.png" alt="Remote"/);
  assert.equal(assets.imageUrl("/" + assets.href(path), files), undefined);
  assert.equal(assets.imageUrl("assets/%ZZ.png", files), undefined);
});

test("workspace backups round-trip attachments, including an explicit empty file list", () => {
  const doc = { name: "Paper", source: "Text", customCss: '@import "book.css";\n' };
  const files = [{ path: "assets/file.bin", contents: "AP8=", id: "local-cache-id" }];
  const parse = (text) => workspace.parse([{ name: "workspace.json", text }]);
  assert.deepEqual(parse(workspace.serialize(doc, files)), { ...doc, assets: [{ path: "assets/file.bin", contents: "AP8=" }] });
  assert.deepEqual(parse(workspace.serialize(doc, [])), { ...doc, assets: [] });
  assert.deepEqual(parse(workspace.serialize(doc)), doc);
});

test("localization rewrites image destinations and shared image references without editing ordinary links", () => {
  const source = [
    '![Two [words]](<https://example.test/a%20b.png> "Inline title")',
    '![Diagram][shared] [Read more][shared]',
    '![shared][] ![shared]',
    '',
    '[shared]: https://example.test/ref.svg "Repeated \\"title\\""',
  ].join("\r\n");
  const references = markdown.webImages(source);
  assert.deepEqual(references.map(({ href }) => href), [
    "https://example.test/a%20b.png", ...Array(3).fill("https://example.test/ref.svg"),
  ]);
  const paths = new Map([
    ["https://example.test/a%20b.png", "assets/a%20b.png"],
    ["https://example.test/ref.svg", "assets/ref.svg"],
  ]);
  const updated = markdown.rewriteImages(source, references, paths);
  assert.ok(updated.includes('![Two [words]](<assets/a%20b.png> "Inline title")'));
  assert.ok(updated.includes('![Diagram](assets/ref.svg "Repeated \\"title\\"") [Read more][shared]'));
  assert.ok(updated.includes('![shared](assets/ref.svg "Repeated \\"title\\"") ![shared](assets/ref.svg "Repeated \\"title\\"")'));
  assert.ok(updated.endsWith(source.split("\r\n").at(-1)));
  assert.equal((updated.match(/\r\n/g) ?? []).length, 4);
});

test("only live Markdown image tokens are considered for downloading", () => {
  const source = [
    "---",
    'abstract: "![Metadata](https://example.test/metadata.png)"',
    "---",
    "",
    "[Link](https://example.test/link.png)",
    "`![Inline code](https://example.test/code.png)`",
    '\\![Escaped](https://example.test/escaped.png)',
    "<!-- ![Hidden](https://example.test/hidden.png) -->",
    "",
    "```md",
    "![Literal](https://example.test/literal.png)",
    "```",
    "",
    "> ![Web image](//example.test/actual.png)",
    "",
    "![Local](assets/existing.png)",
    "",
    "Note.[^figure]",
    "",
    "[^figure]: ![Footnote](https://example.test/footnote.png)",
  ].join("\n");
  assert.deepEqual(markdown.webImages(source).map(({ href }) => href), [
    "//example.test/actual.png", "https://example.test/footnote.png",
  ]);
});

test("localization preserves the original blockquote prefixes and multiline image title", () => {
  const source = '> ![A figure](\n>   <https://example.test/figure.png>\n>   "Caption"\n> )';
  const references = markdown.webImages(source);
  assert.equal(references.length, 1);
  const paths = new Map([["https://example.test/figure.png", "assets/figure.png"]]);
  assert.equal(markdown.rewriteImages(source, references, paths),
    source.replace("https://example.test/figure.png", "assets/figure.png"));
});

test("downloads each URL once, keeps bytes, and chooses filenames without overwriting existing assets", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const github = "https://github.com/owner/repo/raw/main/chart.png";
  const requests = [];
  const { files, paths, failures } = await assets.downloadWebImages(
    [github, github, "https://example.test/chart?format=png"], ["assets/Chart.PNG"],
    { fetch: async (url, options) => {
      requests.push({ url, options });
      return new Response(png, { headers: { "Content-Type": "application/octet-stream" } });
    } },
  );
  assert.deepEqual(requests.map(({ url }) => url), [
    "https://raw.githubusercontent.com/owner/repo/main/chart.png", "https://example.test/chart?format=png",
  ]);
  assert.ok(requests.every(({ options }) => options.credentials === "omit" && options.referrerPolicy === "no-referrer"));
  assert.deepEqual(files.map(({ path }) => path), ["assets/chart-2.png", "assets/chart-3.png"]);
  assert.ok(files.every(({ contents }) => contents === png.toString("base64")));
  assert.equal(paths.get(github), "assets/chart-2.png");
  assert.deepEqual(failures, []);
});

test("blocked downloads and non-image responses leave their Markdown references unchanged", async () => {
  const source = [
    "![Artwork](https://example.test/ready.svg)",
    "![Blocked](https://example.test/blocked.png)",
    "![Error page](https://example.test/html.png)",
  ].join("\n\n");
  const references = markdown.webImages(source);
  const result = await assets.downloadWebImages(references.map(({ href }) => href), [], {
    fetch: async (url) => {
      if (url.endsWith("blocked.png")) throw new TypeError("Failed to fetch");
      if (url.endsWith("html.png")) return new Response("<html>sign in</html>");
      return new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    },
  });
  assert.deepEqual(result.files.map(({ path }) => path), ["assets/ready.svg"]);
  assert.deepEqual(result.failures.map(({ url }) => url), references.slice(1).map(({ href }) => href));
  assert.equal(markdown.rewriteImages(source, references, result.paths),
    source.replace("https://example.test/ready.svg", "assets/ready.svg"));
});

test("custom CSS can load a font of assets/, and the text cannot show one as an image", async () => {
  const { build } = require("./library-helpers.js");
  const files = new Map([["assets/My Font.otf", { contents: "T1RUTw==" }]]);
  const css = '@import "article.css";\n@font-face { font-family: "Mine"; src: url("assets/My%20Font.otf") format("opentype"); }\n';
  const embedded = await build("![a](assets/My%20Font.otf)\n", css, { files });
  assert.match(embedded.html, /src: url\("data:font\/otf;base64,T1RUTw=="\) format\("opentype"\)/);
  assert.doesNotMatch(embedded.html, /<img[^>]*data:font/);
  const linked = await build("Text\n", css, { files }, { linkFiles: true });
  assert.match(linked.html, /src: url\("assets\/My%20Font\.otf"\)/);
});
