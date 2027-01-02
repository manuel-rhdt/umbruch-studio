const test = require("node:test");
const assert = require("node:assert/strict");
const HeliumFonts = require("../public/web-fonts.js");
const HeliumStyles = require("../public/styles.js");

const ttf = (extra = "") => new Uint8Array([0, 1, 0, 0, ...Buffer.from(extra)]);
const okFetch = (log) => async (url) => {
  log?.push(url);
  return { ok: true, status: 200, arrayBuffer: async () => ttf(url).buffer, clone() { return this; } };
};
const page = (css) => `<!DOCTYPE html><html><head><style>\n${css}</style></head><body>"Lato"</body></html>`;

test("every family has a generic family, a regular face and a unique name", () => {
  const names = HeliumFonts.FAMILIES.map((f) => f.family);
  assert.equal(new Set(names).size, names.length);
  for (const f of HeliumFonts.FAMILIES) {
    assert.match(f.generic, /^(serif|sans-serif|monospace|math)$/);
    assert.equal(f.faces[0].name, "Regular", f.family);
    for (const { url } of f.faces) assert.match(url, /^https:\/\/cdn\.jsdelivr\.net\/(gh\/google\/fonts@[\da-f]{40}\/ofl|npm\/computer-modern@\d+\.\d+\.\d+)\/[^\[\] ]+\.ttf$/);
  }
});

test("a font setting with `fonts: true` offers the families in groups, and of one kind if it names it", () => {
  const css = `/* @settings
name: Fonts
id: f
settings:
  - id: font
    title: Font
    type: variable-select
    fonts: true
    options:
      - label: Gyre
        value: '"TeX Gyre Termes", serif'
*/
:root { --font: "Lato", sans-serif; }`;
  const { sections, errors } = HeliumStyles.parseSettings(css);
  assert.deepEqual(errors, []);
  const [font] = sections[0].settings;
  assert.equal(font.default, '"Lato", sans-serif');
  assert.equal(font.options[0].group, undefined);
  assert.equal(font.options.find((o) => o.label === "Lato").group, "Google Fonts");
  assert.ok(!font.options.some((o) => /math/i.test(o.value)), "a math font is not for text");
  const code = HeliumStyles.parseSettings(css.replace("fonts: true", "fonts: monospace")).sections[0].settings;
  assert.deepEqual(code, [], "Lato is not one of them");
  assert.ok(HeliumFonts.options("monospace").every((o) => o.value.endsWith(", monospace")));
  assert.deepEqual(HeliumFonts.options("math").map((o) => o.label), ["Noto Sans Math"]);
  assert.equal(HeliumStyles.check(font, '"Lato", sans-serif'), '"Lato", sans-serif');
});

test("embed adds @font-face rules only for the families that the style names", async () => {
  const urls = [];
  const { html, warnings } = await HeliumFonts.embed(page(':root { --body-font: "Lato", sans-serif; }\nh1 { font-family: "TeX Gyre Heros"; }'), { fetch: okFetch(urls) });
  assert.deepEqual(warnings, []);
  assert.equal(html.match(/@font-face/g).length, 4);
  assert.match(html, /font-family: "Lato"; font-weight: 700; font-style: italic; src: url\(data:font\/ttf;base64,/);
  assert.ok(urls.every((u) => /^https:\/\/cdn\.jsdelivr\.net\/gh\/google\/fonts@[^/]+\/ofl\/lato\/Lato-(Bold)?(Italic|Regular)?\.ttf$/.test(u)), urls.join());
  assert.match(html, /<style>\n@font-face/);
});

test("font discovery handles empty strings, comments and either kind of quotes", () => {
  const css = `/* unmatched " and ' */ p::before { content: ""; } p { font-family: "Lato", sans-serif; }\n` +
    `a::after { content: '"'; } b { font-family: 'Cardo', serif; }`;
  assert.deepEqual(HeliumFonts.familiesIn(css).map((family) => family.family), ["Lato", "Cardo"]);
});

test("the default style discovers the selected document font", async () => {
  const { html } = require("./library-helpers.js").htmlPage("<p>A paragraph.</p>", "default", { font: '"Lato", sans-serif' });
  const { html: embedded, warnings } = await HeliumFonts.embed(html, { fetch: okFetch() });
  assert.deepEqual(warnings, []);
  assert.equal((embedded.match(/@font-face/g) || []).length, 4);
  assert.match(embedded, /font-family: "Lato"; font-weight: 400; font-style: normal; src: url\(data:font\/ttf;base64,/);
});

test("a variable font has one file for all weights, and the rule says which", async () => {
  const { html } = await HeliumFonts.embed(page('code { font-family: "JetBrains Mono", monospace; }'), { link: true });
  assert.match(html, /font-family: "JetBrains Mono"; font-weight: 100 800; font-style: normal; src: url\([^)]*JetBrainsMono%5Bwght%5D\.ttf\)/);
  assert.equal(html.match(/@font-face/g).length, 2);
});

test("a family that the document brings itself is not loaded", async () => {
  const doc = page('@font-face { font-family: "Lato"; src: url(data:font/otf;base64,AAAA); } body { font-family: "Lato", sans-serif; }');
  const urls = [];
  assert.equal((await HeliumFonts.embed(doc, { fetch: okFetch(urls) })).html, doc);
  assert.deepEqual(urls, []);
});

test("a document without such a font is returned unchanged and fetches nothing", async () => {
  const doc = page('body { font-family: "TeX Gyre Termes", serif; }');
  const urls = [];
  const result = await HeliumFonts.embed(doc, { fetch: okFetch(urls) });
  assert.equal(result.html, doc);
  assert.equal(urls.length, 0);
});

test("a companion stylesheet embeds its font faces without an HTML wrapper", async () => {
  const source = 'body { font-family: "Crimson Text", serif; }';
  const { css, warnings } = await HeliumFonts.embedStylesheet(source, { fetch: okFetch() });
  assert.deepEqual(warnings, []);
  assert.match(css, /^@font-face \{ font-family: "Crimson Text"/);
  assert.match(css, /src: url\(data:font\/ttf;base64,/);
  assert.ok(css.endsWith(source));
  assert.doesNotMatch(css, /<style>/);
});

test("a failing family becomes a warning, a failing optional face is skipped", async () => {
  const failing = async (url) => (url.includes("/carlito/") ? { ok: false, status: 404 } : url.endsWith("Arvo-Bold.ttf") ? { ok: false, status: 404 } : okFetch()(url));
  const { html, warnings } = await HeliumFonts.embed(page('a { font-family: "Carlito", sans-serif; } b { font-family: "Arvo", serif; }'), { fetch: failing });
  assert.equal(html.match(/@font-face/g).length, 3, "Arvo has three of four faces, Carlito none");
  assert.ok(warnings.some((w) => /Carlito.*HTTP 404.*sans-serif is used instead/.test(w)), warnings.join("\n"));
  assert.ok(warnings.some((w) => /Arvo Bold/.test(w)));
  assert.ok(warnings.every((w) => w.startsWith("[WARN web-fonts] ")));
});

test("something that is not a font file is rejected", async () => {
  const html404 = async () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode("<html>").buffer, clone() { return this; } });
  const { html, warnings } = await HeliumFonts.embed(page('a { font-family: "Cardo", serif; }'), { fetch: html404 });
  assert.ok(!html.includes("@font-face"));
  assert.match(warnings[0], /not a font file/);
});
