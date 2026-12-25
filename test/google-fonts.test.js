const test = require("node:test");
const assert = require("node:assert/strict");
const HeliumFonts = require("../public/google-fonts.js");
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
    assert.match(f.generic, /^(serif|sans-serif|monospace)$/);
    assert.ok(f.faces.startsWith("r"), f.family);
    assert.match(f.dir, /^(ofl|apache)\//);
  }
});

test("a font setting with `fonts: true` offers the Google families in a group", () => {
  const css = `/* @settings
name: Fonts
id: f
settings:
  - id: font
    title: Font
    type: variable-select
    fonts: true
    default: '"Lato", sans-serif'
    options:
      - label: Gyre
        value: '"TeX Gyre Termes", serif'
*/`;
  const { sections, errors } = HeliumStyles.parseTemplate(css);
  assert.deepEqual(errors, []);
  const [font] = sections[0].settings;
  assert.equal(font.default, '"Lato", sans-serif');
  assert.equal(font.options[0].group, undefined);
  assert.equal(font.options[1].group, "Google Fonts");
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

test("the actual default template discovers the selected document font", async () => {
  require("../public/default-template.js");
  const html = HeliumStyles.buildDocument("<p>A paragraph.</p>", globalThis.HELIUM_DEFAULT_TEMPLATE,
    { "font": '"Lato", sans-serif' }, "test");
  const { html: embedded, warnings } = await HeliumFonts.embed(html, { fetch: okFetch() });
  assert.deepEqual(warnings, []);
  assert.equal((embedded.match(/@font-face/g) || []).length, 4);
  assert.match(embedded, /font-family: "Lato"; font-weight: 400; font-style: normal; src: url\(data:font\/ttf;base64,/);
});

test("a document without a Google font is returned unchanged and fetches nothing", async () => {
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
  assert.ok(warnings.every((w) => w.startsWith("[WARN google-fonts] ")));
});

test("something that is not a font file is rejected", async () => {
  const html404 = async () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode("<html>").buffer, clone() { return this; } });
  const { html, warnings } = await HeliumFonts.embed(page('a { font-family: "Cardo", serif; }'), { fetch: html404 });
  assert.ok(!html.includes("@font-face"));
  assert.match(warnings[0], /not a font file/);
});
