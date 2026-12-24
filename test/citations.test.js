const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { basename, join } = require("node:path");
const { test } = require("node:test");
const CSL = require("citeproc");
const { prepare } = require("../public/citations.js");
const { renderDocument, splitFrontMatter } = require("../public/markdown.js");
const { documentParts } = require("../public/styles.js");

const doe = {
  id: "doe",
  type: "book",
  author: [{ family: "Doe", given: "Jane" }],
  issued: { "date-parts": [[2024]] },
  title: "Über das Lesen",
};
const roe = {
  id: "roe",
  type: "book",
  author: [{ family: "Roe", given: "Richard" }],
  issued: { "date-parts": [[2020]] },
  title: "Writing",
};

async function render(body, { references = [doe, roe], style, fields = "", requests = [] } = {}) {
  const source = `---\nbibliography: assets/refs.json\n${style ? "csl: assets/style.csl\n" : ""}${fields}---\n\n${body}`;
  const frontMatter = splitFrontMatter(source);
  const files = { "assets/refs.json": JSON.stringify(references), "assets/style.csl": style };
  const citations = await prepare(frontMatter.meta, (path) => files[path], {
    loadCSL: async () => CSL,
    load: (path) => {
      requests.push(path);
      if (path.startsWith("https://cdn.jsdelivr.net/")) {
        return readFile(join(__dirname, "fixtures/csl", basename(path)), "utf8");
      }
      return readFile(join(__dirname, "../public", path), "utf8");
    },
  });
  return renderDocument(source, { frontMatter, citations });
}

// the text as the style wrote it, without the links to the bibliography
const unlinked = (html) => html.replace(/<a class="xref xref-cite"[^>]*>(.*?)<\/a>/gs, "$1");
// the same with a link written as {key: text}, which is easier to read in a test
const readable = (html) => html.replace(/<a class="xref xref-cite" href="#ref-([^"]*)" role="doc-biblioref">(.*?)<\/a>/gs, "{$1: $2}");

function style(type, citation, bibliography) {
  return `<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0" class="${type}">
    <info><title>Test Style</title><id>https://example.test/test</id><updated>2026-01-01T00:00:00Z</updated></info>
    ${citation}${bibliography}
  </style>`;
}

test("citeproc-js formats clusters, locators, and a bibliography from workspace CSL JSON", async () => {
  const { html, errors } = await render("Text [@roe; @doe, pp. 12–14]. Then @doe.", {
    references: { items: [doe, roe, { ...doe, id: "uncited", title: "Uncited book" }] },
    fields: "reference-section-title: Works cited\n",
  });
  assert.deepEqual(errors, []);
  assert.match(unlinked(html), /\(Roe, 2020; Doe, 2024, pp\. 12–14\)/);
  assert.match(html, /Doe \(2024\)/);
  assert.match(html, /<h2>Works cited<\/h2>/);
  assert.match(html, /Über das Lesen/);
  assert.doesNotMatch(html, /Uncited book|assets\/refs\.json/);
  assert.ok(html.indexOf("Über das Lesen") < html.indexOf("Writing"));
  const linked = documentParts(html, "", {}, "Test", "en", "doc.css");
  assert.match(linked.html, /href="doc\.css"/);
  assert.match(linked.css, /csl-hanging-indent/);
});

test("note styles share numbering with native Markdown footnotes", async () => {
  const noteStyle = style("note",
    '<citation><layout><text variable="title" font-style="italic"/></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html, errors } = await render("First [@doe]. Footnote[^one]. Last [@roe]. Again[^one].\n\n[^one]: Note [@doe].",
    { style: noteStyle });
  assert.deepEqual(errors, []);
  assert.match(html, /data-footnote-number="1"><i>Über das Lesen<\/i>/);
  assert.match(html, /id="fn1" role="doc-footnote" data-footnote-number="2">Note <span class="citation">/);
  assert.match(html, /data-footnote-number="3"><i>Writing<\/i>/);
  assert.match(html, /href="#fn1" id="fnref1:1">2<\/a>/);
});

test("ordinary Markdown keeps its syntax and unresolved citation clusters stay visible", async () => {
  const source = "`[@doe]` [@doe](https://example.test) \\[@doe] [@missing; @doe] @fig-image foo@doe.org";
  const { html, errors } = await render(source);
  assert.deepEqual(errors, ["cross-reference: no element has the id fig-image", "citation: unknown key @missing"]);
  assert.match(html, /<code>\[@doe\]<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.test">@doe<\/a>/);
  assert.match(html, /\[@doe\] \[@missing; @doe\]/);
  assert.match(html, /href="#fig-image"/);
  assert.match(html, /mailto:foo@doe.org/);
  assert.doesNotMatch(html, /doc-bibliography/);
  assert.match(renderDocument("[@doe]").html, /\[@doe\]/);
});

test("year suffixes are updated in earlier citations and bibliography", async () => {
  const { html } = await render("First [@doe]. Second [@more].", {
    references: [doe, { ...doe, id: "more", title: "Zug" }],
  });
  assert.match(unlinked(html), /First .*\(Doe, 2024a\)/);
  assert.match(unlinked(html), /Second .*\(Doe, 2024b\)/);
});

test("a workspace CSL style controls numeric citations and bibliography ordering", async () => {
  const numericStyle = style("in-text",
    '<citation><layout prefix="[" suffix="]"><text variable="citation-number"/></layout></citation>',
    '<bibliography second-field-align="flush"><layout><text variable="citation-number" suffix="."/><text variable="title"/></layout></bibliography>');
  const { html, errors } = await render("First [@roe], then [@doe], again [@roe].", { style: numericStyle });
  assert.deepEqual(errors, []);
  assert.match(unlinked(html), /First .*\[1\].* then .*\[2\].* again .*\[1\]/);
  assert.match(html, /csl-align-flush/);
  assert.ok(html.indexOf("Writing") < html.indexOf("Über das Lesen"));
});

test("Welsh uses the official catalog even though citeproc-js has no built-in Welsh dialect", async () => {
  const requests = [];
  const { html, errors } = await render("Text [@doe, pp. 12–14].", { fields: "lang: cy\n", requests });
  assert.deepEqual(errors, []);
  assert.match(html, /Doe, 2024, tt\. 12–14/);
  assert.match(html, /<h2>Cyfeirnodau<\/h2>/);
  assert.deepEqual(requests.filter((request) => request.startsWith("https:")).map((path) => basename(path)), ["locales-cy-GB.xml"]);
});

test("a style's language overrides the document and an unlisted dialect uses the primary locale", async () => {
  const frenchStyle = style("in-text",
    '<citation><layout><text term="and"/><text variable="title" prefix=" "/></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>')
    .replace('class="in-text"', 'class="in-text" default-locale="fr-BE"');
  const { html, errors } = await render("Text [@doe].", { style: frenchStyle, fields: "lang: cy\n" });
  assert.deepEqual(errors, []);
  assert.match(unlinked(html), />et Über das Lesen<\/span>/);
  assert.match(html, /<h2>Références<\/h2>/);
});

test("a language outside the catalog uses English and still accepts a custom heading", async () => {
  const requests = [];
  const { html, errors } = await render("Text [@doe, p. 12].", {
    fields: "lang: qaa\nreference-section-title: Sources\n", requests,
  });
  assert.deepEqual(errors, []);
  assert.match(html, /Doe, 2024, p\. 12/);
  assert.match(html, /<h2>Sources<\/h2>/);
  assert.ok(requests.every((path) => path.startsWith("csl/")));
});

test("reports invalid data and missing workspace files before loading citeproc-js", async () => {
  const meta = { bibliography: "assets/refs.json" };
  await assert.rejects(prepare(meta, () => undefined), /Workspace file assets\/refs.json is missing/);
  await assert.rejects(prepare(meta, () => "{}"), /CSL JSON array/);
  await assert.rejects(prepare(meta, () => JSON.stringify([doe, doe])), /Duplicate citation key doe/);
  await assert.rejects(prepare({ ...meta, csl: "assets/style.csl" }, (path) =>
    path.endsWith(".json") ? "[]" : "<style><info/></style>"), /independent CSL style/);
});

test("a key of the bibliography is a citation even if it looks like a cross-reference", async () => {
  const thm = { ...doe, id: "thm:doe" };
  const { html } = await render("As @thm:doe shows, see [@thm:doe] and @thm:other and @eq-x.", { references: [thm, roe] });
  assert.match(unlinked(html), /<span class="citation">Doe \(2024\)<\/span> shows/);
  assert.match(unlinked(html), /\(Doe, 2024\)/);
  assert.match(html, /<div class="csl-entry" id="ref-thm:doe">/);
  assert.match(html, /class="xref xref-thm xref-missing" href="#thm:other"/); // no such key: a cross-reference
  assert.match(html, /class="xref xref-eq xref-missing" href="#eq-x"/);
});

test("with citations the boundary still carries everything: the bibliography is in body_html", async () => {
  const { renderBody, assemble } = require("../public/markdown.js");
  const source = "---\nbibliography: assets/refs.json\ntitle: T\n---\n\nSee [@doe].\n";
  const frontMatter = splitFrontMatter(source);
  const citations = await prepare(frontMatter.meta, () => JSON.stringify([doe]), {
    loadCSL: async () => CSL,
    load: (path) => readFile(join(__dirname, "../public", path), "utf8"),
  });
  const parts = renderBody(source, { frontMatter, citations });
  assert.match(unlinked(parts.body_html), /\(Doe, 2024\)/);
  assert.match(parts.body_html, /<section class="bibliography" role="doc-bibliography">/);
  assert.equal(parts.model.meta.bibliography, "assets/refs.json");
  const sent = JSON.parse(JSON.stringify({ body_html: parts.body_html, model: parts.model }));
  assert.equal(assemble(sent), renderDocument(source, { frontMatter, citations }).html);
  assert.doesNotMatch(assemble(sent), /class="bibliography">|assets\/refs/); // the field names are not shown in the header
});

const poe = { id: "poe", type: "chapter", author: [{ family: "Poe" }], issued: { "date-parts": [[2002]] }, title: "Reading" };
const more = { ...doe, id: "more", title: "Zug" };

test("citations are linked to their entries, one link for each work", async () => {
  const { html } = await render("A [@roe; @doe, pp. 12–14]. B @doe. C [-@doe].");
  const text = readable(html);
  assert.match(text, /A <span class="citation">\(\{roe: Roe, 2020\}; \{doe: Doe, 2024, pp\. 12–14\}\)<\/span>/);
  assert.match(text, /B <span class="citation">\{doe: Doe \(2024\)\}<\/span>/);
  assert.match(text, /C <span class="citation">\(\{doe: 2024\}\)<\/span>/);
  assert.match(html, /<div class="csl-entry" id="ref-doe">Doe/);
  assert.match(html, /<div class="csl-entry" id="ref-roe">Roe/);
});

test("the numbers of a numeric style are linked, also a lone number in brackets and the ends of a range", async () => {
  const cited = async (layout) => {
    const css = style("in-text", `<citation collapse="citation-number"><sort><key variable="citation-number"/></sort>${layout}</citation>`,
      '<bibliography><layout><text variable="title"/></layout></bibliography>');
    const { html } = await render("A [@roe]. B [@roe; @doe; @poe]. C [@doe; @roe].", { style: css, references: [doe, roe, poe] });
    return [...readable(html).matchAll(/<span class="citation">(.*?)<\/span>/g)].map(([, text]) => text);
  };
  assert.deepEqual(await cited('<layout prefix="[" suffix="]" delimiter=", "><text variable="citation-number"/></layout>'),
    ["[{roe: 1}]", "[{roe: 1}–{poe: 3}]", "[{roe: 1}, {doe: 2}]"]);
  assert.deepEqual(await cited('<layout vertical-align="sup" delimiter=","><text variable="citation-number"/></layout>'),
    ["<sup>{roe: 1}</sup>", "<sup>{roe: 1}–{poe: 3}</sup>", "<sup>{roe: 1},{doe: 2}</sup>"]);
});

const citedText = (html) => readable(html).match(/<p[^>]*>(.*?)<\/p>/s)[1].replace(/<span class="citation">(.*?)<\/span>/gs, "$1");

// The expected texts of the next three tests are what Pandoc 3.9 prints for these citations.
test("a narrative citation is only the number or label in a style that has no author in its citations", async () => {
  const bibliography = '<bibliography><layout><text variable="title"/></layout></bibliography>';
  const cited = async (layout) => {
    const { html, errors } = await render("As @doe shows, and @roe; see [@doe; @roe].", { style: style("in-text", `<citation>${layout}</citation>`, bibliography) });
    assert.deepEqual(errors, []);
    return citedText(unlinked(html));
  };
  assert.equal(await cited('<layout prefix="[" suffix="]" delimiter=", "><text variable="citation-number"/></layout>'), "As [1] shows, and [2]; see [1, 2].");
  assert.equal(await cited('<layout prefix="[" suffix="]" delimiter="; "><text variable="citation-label"/></layout>'), "As [Doe24] shows, and [Roe20]; see [Doe24; Roe20].");
});

test("a raised number follows the text without the space of the source", async () => {
  const css = style("in-text", '<citation><layout vertical-align="sup" delimiter=","><text variable="citation-number"/></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html } = await render("As @doe shows [@roe], *also* [@doe]\nand in the next line\n[@doe; @roe]. *[@doe]*", { style: css });
  assert.equal(citedText(unlinked(html)),
    "As<sup>1</sup> shows<sup>2</sup>, <em>also</em><sup>1</sup>\nand in the next line<sup>1,2</sup>. <em><sup>1</sup></em>");
  const inText = await render("As @doe shows [@roe].");
  assert.equal(citedText(unlinked(inText.html)), "As Doe (2024) shows (Roe, 2020).");
});

test("a citation without a year is only the author, and one without anything prints nothing and is named in the log", async () => {
  const css = style("in-text", '<citation><layout prefix="(" suffix=")"><group delimiter=" "><names variable="author"><name form="short"/></names><text variable="locator"/></group></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html, errors } = await render("As @doe says, @nobody and [@nobody] do not. See [@doe, p. 3].",
    { style: css, references: [doe, { id: "nobody", type: "book", title: "Untold" }] });
  assert.equal(citedText(html), "As {doe: Doe} says,  and  do not. See ({doe: Doe 3}).");
  assert.deepEqual(errors, ["citation: the style prints nothing for @nobody", "citation: the style prints nothing for [@nobody]"]);
});

test("a note follows the text without the space of the source, but a citation in a footnote keeps it", async () => {
  const css = style("note", '<citation><layout suffix="."><text variable="title"/></layout></citation>', '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html } = await render("Text [@doe] more.[^a]\n\n[^a]: See [@roe]", { style: css });
  assert.match(html, /Text<span class="footnote" id="csl-note-1"/);
  assert.match(html, /See <span class="citation">Writing/);
});

test("year suffixes that share a name are linked each to its own work", async () => {
  const css = style("in-text",
    `<citation collapse="year-suffix" year-suffix-delimiter=", " disambiguate-add-year-suffix="true"><layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=" "><names variable="author"><name form="short"/></names><date variable="issued"><date-part name="year"/></date></group>
    </layout></citation>`,
    '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html } = await render("A [@doe; @more].", { style: css, references: [doe, more] });
  assert.match(readable(html), /\(\{doe: Doe 2024a\}, \{more: b\}\)/);
});

test("a citation is not linked if the style has no entry for it, nor in the notes of a note style", async () => {
  const citation = '<citation><layout prefix="(" suffix=")" delimiter="; "><names variable="author"/></layout></citation>';
  const layout = '<layout><text variable="title"/></layout>';
  const references = [doe, poe];
  const none = await render("A [@doe] and @doe.", { style: style("in-text", citation, ""), references });
  assert.doesNotMatch(none.html, /<a\b/);
  const some = await render("A [@doe; @poe] and @poe.",
    { style: style("in-text", citation, `<bibliography exclude-types="chapter">${layout}</bibliography>`), references });
  assert.match(readable(some.html), /\(\{doe: Jane Doe\}; Poe\)/);
  assert.doesNotMatch(some.html, /ref-poe/);
  const note = await render("A [@doe].", { style: style("note", citation, `<bibliography>${layout}</bibliography>`), references });
  assert.match(note.html, /data-footnote-number="1">\(Jane Doe\)/);
});

test("a web address inside a citation keeps its own link", async () => {
  const css = style("in-text", '<citation><layout prefix="(" suffix=")" delimiter="; "><group delimiter=", "><names variable="author"/><text variable="URL"/></group></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>');
  const { html } = await render("A [@doe]. B @doe.", { style: css, references: [{ ...doe, URL: "https://a.test/" }] });
  assert.match(readable(html), /A <span class="citation">\(\{doe: Jane Doe,\} <a href="https:\/\/a\.test\/">https:\/\/a\.test\/<\/a>\)/);
  assert.doesNotMatch(html, /<a [^>]*>(?:(?!<\/a>).)*<a /);
});

test("a DOI and a web address of the bibliography are linked, other values stay text", async () => {
  const entry = async (fields) => {
    const { html } = await render("See [@doe].", { references: [{ ...doe, ...fields }] });
    return html.match(/<\/i>\. (.*)\.<\/div>/)[1];
  };
  assert.equal(await entry({ DOI: "10.1002/spe.1" }), '<a href="https://doi.org/10.1002/spe.1">https://doi.org/10.1002/spe.1</a>');
  assert.equal(await entry({ DOI: "https://doi.org/10.1002/spe.1" }), '<a href="https://doi.org/10.1002/spe.1">https://doi.org/10.1002/spe.1</a>');
  assert.equal(await entry({ DOI: "10.1002/43:3<338::AID>3.0" }),
    '<a href="https://doi.org/10.1002/43:3&#60;338::AID&#62;3.0">https://doi.org/10.1002/43:3&#60;338::AID&#62;3.0</a>');
  assert.equal(await entry({ URL: "https://a.test/?a=1&b=2" }), '<a href="https://a.test/?a=1&#38;b=2">https://a.test/?a=1&#38;b=2</a>');
  assert.equal(await entry({ URL: "www.a.test/x" }), "www.a.test/x");
  assert.equal(await entry({ URL: "javascript:alert(1)" }), "javascript:alert(1)");
});

test("bibliography markup from the style cannot bring in other elements or attributes", async () => {
  const hostile = { ...doe, id: "h", title: '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>' };
  const { html } = await render("See [@h].", { references: [hostile] });
  assert.doesNotMatch(html, /<(?:script|img)\b|<a href="javascript/i); // no such elements, only their text
  assert.match(html, /&#60;script&#62;/);
});

const bibtex = `% comment
@article{muller2024,
  author = {M{\\"u}ller, Hans and Doe, Jane},
  title = {{\\"U}ber {Lesen} and $\\alpha$ decay},
  journal = {Journal of Reading}, year = {2024}, volume = {3}, pages = {10--20},
}
@book{roe2020, author = "Roe, Richard", title = "Writing", publisher = {Press}, year = 2020}
`;

async function renderBib(body, files, meta = "bibliography: assets/refs.bib\n") {
  const { Cite } = require("@citation-js/core");
  require("@citation-js/plugin-bibtex");
  const source = `---\n${meta}---\n\n${body}`;
  const frontMatter = splitFrontMatter(source);
  const citations = await prepare(frontMatter.meta, (path) => files[path], {
    loadCSL: async () => CSL,
    loadBibtex: async () => (text) => new Cite(text).data,
    load: (path) => readFile(join(__dirname, "../public", path), "utf8"),
  });
  return renderDocument(source, { frontMatter, citations });
}

test("a .bib file is the bibliography: accents, math and page ranges are converted", async () => {
  const { html, errors } = await renderBib("See [@muller2024, p. 12] and @roe2020.", { "assets/refs.bib": bibtex });
  assert.deepEqual(errors, []);
  assert.match(unlinked(html), /\(Müller and Doe, 2024, p\. 12\)/);
  assert.match(html, /Roe \(2020\)/);
  assert.match(html, /Über Lesen and α decay/);
  assert.match(html, /Journal of Reading/);
  assert.ok(html.indexOf("Müller") < html.indexOf("Roe, R."));
});

test("an invalid .bib file and a wrong extension are reported", async () => {
  await assert.rejects(renderBib("x", { "assets/refs.bib": "not bibtex at all" }), /refs\.bib is not valid BibTeX/);
  await assert.rejects(renderBib("x", { "assets/refs.json": "{ nope" }, "bibliography: assets/refs.json\n"), /refs\.json is not valid JSON/);
  await assert.rejects(renderBib("x", { "assets/refs.bib": bibtex }, "bibliography: refs.bib\n"), /must name a workspace file under assets/);
});

test("BibTeX is not loaded for a CSL JSON bibliography", async () => {
  let loaded = false;
  const files = { "assets/refs.json": JSON.stringify([doe]) };
  await prepare({ bibliography: "assets/refs.json" }, (path) => files[path], {
    loadCSL: async () => CSL,
    loadBibtex: async () => { loaded = true; },
    load: (path) => readFile(join(__dirname, "../public", path), "utf8"),
  });
  assert.equal(loaded, false);
});

test("citations in the abstract come first in the order and are formatted", async () => {
  const pipeline = require("../public/pipeline.js");
  const bibJson = JSON.stringify([
    { id: "b", type: "book", author: [{ family: "Beta", given: "B" }], issued: { "date-parts": [[2001]] }, title: "B" },
    { id: "a", type: "book", author: [{ family: "Alpha", given: "A" }], issued: { "date-parts": [[2000]] }, title: "A" },
  ]);
  const files = new Map([["assets/r.json", { contents: Buffer.from(bibJson).toString("base64") }]]);
  const r = await pipeline.build({
    source: "---\ntitle: T\nbibliography: assets/r.json\nabstract: We follow @a and cite [@b].\n---\n\n# H {#sec-h}\n\nBody cites @b.\n",
    name: "n", template: "", styleValues: {}, files,
  }, { citationLoaders: require("../scripts/helium.js").citationLoaders });
  assert.deepEqual(r.errors, []);
  assert.match(unlinked(r.html), /<div class="abstract">\n<p>We follow <span class="citation">Alpha \(2000\)<\/span> and cite <span class="citation">\(Beta, 2001\)<\/span>\.<\/p>/);
  assert.match(unlinked(r.html), /Body cites <span class="citation">Beta \(2001\)<\/span>\./);
  const bib = r.html.slice(r.html.indexOf('role="doc-bibliography"'));
  assert.ok(bib.indexOf("Alpha") < bib.indexOf("Beta"));
});
