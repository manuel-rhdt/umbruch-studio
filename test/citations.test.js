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

// Without the links from the citations to the entries, which have tests of their own (they use `linked`).
const unlinked = (html) => html.replace(/<a class="xref xref-cite"[^>]*>(.*?)<\/a>/g, "$1").replace(/<div id="ref-[^"]*">\n([^]*?<\/div>\n)<\/div>\n/g, "$1");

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
  const result = renderDocument(source, { frontMatter, citations });
  return { ...result, html: unlinked(result.html), linked: result.html };
}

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
  assert.match(html, /\(Roe, 2020; Doe, 2024, pp\. 12–14\)/);
  assert.match(html, /Then .*\(Doe, 2024\)/);
  assert.match(html, /<h2 id="bibliography">Works cited<\/h2>/);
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
  assert.match(html, /First .*\(Doe, 2024a\)/);
  assert.match(html, /Second .*\(Doe, 2024b\)/);
});

test("a workspace CSL style controls numeric citations and bibliography ordering", async () => {
  const numericStyle = style("in-text",
    '<citation><layout prefix="[" suffix="]"><text variable="citation-number"/></layout></citation>',
    '<bibliography second-field-align="flush"><layout><text variable="citation-number" suffix="."/><text variable="title"/></layout></bibliography>');
  const { html, errors } = await render("First [@roe], then [@doe], again [@roe].", { style: numericStyle });
  assert.deepEqual(errors, []);
  assert.match(html, /First .*\[1\].* then .*\[2\].* again .*\[1\]/);
  assert.match(html, /csl-align-flush/);
  assert.ok(html.indexOf("Writing") < html.indexOf("Über das Lesen"));
});

test("Welsh uses the official catalog even though citeproc-js has no built-in Welsh dialect", async () => {
  const requests = [];
  const { html, errors } = await render("Text [@doe, pp. 12–14].", { fields: "lang: cy\n", requests });
  assert.deepEqual(errors, []);
  assert.match(html, /Doe, 2024, tt\. 12–14/);
  assert.match(html, /<h2 id="bibliography">Cyfeirnodau<\/h2>/);
  assert.deepEqual(requests.filter((request) => request.startsWith("https:")).map((path) => basename(path)), ["locales-cy-GB.xml"]);
});

test("a style's language overrides the document and an unlisted dialect uses the primary locale", async () => {
  const frenchStyle = style("in-text",
    '<citation><layout><text term="and"/><text variable="title" prefix=" "/></layout></citation>',
    '<bibliography><layout><text variable="title"/></layout></bibliography>')
    .replace('class="in-text"', 'class="in-text" default-locale="fr-BE"');
  const { html, errors } = await render("Text [@doe].", { style: frenchStyle, fields: "lang: cy\n" });
  assert.deepEqual(errors, []);
  assert.match(html, />et Über das Lesen<\/span>/);
  assert.match(html, /<h2 id="bibliography">Références<\/h2>/);
});

test("a language outside the catalog uses English and still accepts a custom heading", async () => {
  const requests = [];
  const { html, errors } = await render("Text [@doe, p. 12].", {
    fields: "lang: qaa\nreference-section-title: Sources\n", requests,
  });
  assert.deepEqual(errors, []);
  assert.match(html, /Doe, 2024, p\. 12/);
  assert.match(html, /<h2 id="bibliography">Sources<\/h2>/);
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
  assert.match(html, /<span class="citation">\(Doe, 2024\)<\/span> shows/);
  assert.match(html, /\(Doe, 2024\)/);
  assert.match(html, /class="xref xref-thm xref-missing" href="#thm:other"/); // no such key: a cross-reference
  assert.match(html, /class="xref xref-eq xref-missing" href="#eq-x"/);
});

test("with citations the boundary still carries everything: the bibliography is in body_html", async () => {
  const { renderBody, templateVariables } = require("../public/markdown.js");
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
  assert.deepEqual(templateVariables(sent), templateVariables(parts));
});

test("a key without brackets is the same citation as with them, in every in-text style", async () => {
  const bibliography = '<bibliography><layout><text variable="title"/></layout></bibliography>';
  const cited = async (body, layout) => {
    const { html, errors } = await render(body, { style: layout && style("in-text", `<citation>${layout}</citation>`, bibliography) });
    assert.deepEqual(errors, []);
    return [...html.matchAll(/<span class="citation">(.*?)<\/span>/g)].map(([, text]) => text);
  };
  const number = '<text variable="citation-number"/>';
  for (const [layout, expected, withoutAuthor] of [
    [undefined, "(Doe, 2024)", "(2024)"],
    [`<layout prefix="[" suffix="]">${number}</layout>`, "[1]", "[1]"],
    [`<layout vertical-align="sup">${number}</layout>`, "<sup>1</sup>", "<sup>1</sup>"],
    ['<layout prefix="[" suffix="]"><text variable="citation-label"/></layout>', "[Doe24]", "[Doe24]"],
  ]) {
    assert.deepEqual(await cited("A [@doe] and @doe, by Doe [-@doe].", layout), [expected, expected, withoutAuthor]);
  }
  const author = '<layout prefix="(" suffix=")"><names variable="author"><name form="short"/></names></layout>';
  assert.deepEqual(await cited("A [@doe] and @doe.", author), ["(Doe)", "(Doe)"]);
});

test("numbers in a CSL JSON file give the same as text, also where a style sorts by them", async () => {
  const sorted = style("in-text", '<citation><layout><text variable="citation-number"/></layout></citation>',
    `<bibliography><sort><key variable="volume"/></sort><layout><group delimiter=", ">
      <text variable="title"/><number variable="volume"/><text variable="issue"/><text variable="page"/><text variable="DOI"/></group></layout></bibliography>`);
  const article = (id, fields) => ({ ...doe, id, type: "article-journal", ...fields });
  const numbers = [article("a", { title: 1984, volume: 11, issue: 2, page: 7 }), article("b", { volume: 9, DOI: 10.1002 }), article(3, { volume: 100 })];
  const text = [article("a", { title: "1984", volume: "11", issue: "2", page: "7" }), article("b", { volume: "9", DOI: "10.1002" }), article("3", { volume: "100" })];
  for (const css of [sorted, undefined]) {
    const [fromNumbers, fromText] = await Promise.all([numbers, text].map((references) => render("See [@a; @b; @3].", { style: css, references })));
    assert.deepEqual(fromNumbers.errors, []);
    assert.match(fromNumbers.html, /1984/);
    assert.equal(fromNumbers.html, fromText.html);
  }
});

test("the citations and the bibliography are the HTML of citeproc-js, unchanged but for the links", async () => {
  const markup = { ...doe, id: "markup", DOI: "10.1002/43:3<338::AID>3.0", URL: 'https://a.test/" onclick="a()',
    title: '<script>alert(1)</script><img src=x onerror=alert(1)> <i>In vivo</i> <a href="javascript:alert(1)">x</a>' };
  const references = [doe, roe, markup];
  const numeric = style("in-text", '<citation collapse="citation-number"><layout vertical-align="sup" delimiter=","><text variable="citation-number"/><text variable="title"/></layout></citation>',
    '<bibliography second-field-align="flush"><layout suffix="&lt;b&gt;"><text variable="citation-number"/><text variable="title"/><text variable="URL"/></layout></bibliography>');
  const authorDate = await readFile(join(__dirname, "../public/csl/author-date.csl"), "utf8");
  const locale = await readFile(join(__dirname, "../public/csl/locales-en-US.xml"), "utf8");
  for (const css of [authorDate, numeric]) {
    const engine = new CSL.Engine({ retrieveItem: (id) => structuredClone(references.find((item) => item.id === id)), retrieveLocale: () => locale }, css, "en-US", true);
    engine.opt.development_extensions.wrap_url_and_doi = true;
    const expected = [];
    const before = [];
    for (const [index, ids] of [["doe"], ["doe", "roe"], ["markup"]].entries()) {
      const cluster = { citationID: `c${index}`, citationItems: ids.map((id) => ({ id })), properties: { noteIndex: 0 } };
      for (const [at, text] of engine.processCitationCluster(cluster, before, [])[1]) expected[at] = text;
      before.push([`c${index}`, 0]);
    }
    const { html, errors } = await render("A @doe. B [@doe; @roe]. C [@markup].", { style: css, references });
    assert.deepEqual(errors, []);
    for (const text of expected) assert.ok(html.includes(`<span class="citation">${text}</span>`), text);
    assert.ok(html.includes(`>\n${engine.makeBibliography()[1].join("")}</div>\n`));
    assert.doesNotMatch(html, /<(?:script|img|b)\b|<[^>]*(?:"javascript:|" onclick)/); // citeproc-js has escaped them
  }
});

test("a DOI and a web address of the bibliography are links", async () => {
  const entry = async (fields) => {
    const { html } = await render("See [@doe].", { references: [{ ...doe, ...fields }] });
    return html.match(/<\/i>\. (.*)\.<\/div>/)[1];
  };
  const doi = '<a href="https://doi.org/10.1002/spe.1">https://doi.org/10.1002/spe.1</a>';
  assert.equal(await entry({ DOI: "10.1002/spe.1" }), doi);
  assert.equal(await entry({ DOI: "https://doi.org/10.1002/spe.1" }), doi);
  assert.equal(await entry({ URL: "https://a.test/?a=1&b=2" }), '<a href="https://a.test/?a=1&#38;b=2">https://a.test/?a=1&#38;b=2</a>');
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
  assert.match(unlinked(html), /\(Roe, 2020\)/);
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
    name: "n", templateHtml: "<div>$abstract$</div>\n<main>$body$</main>\n", template: "", styleValues: {}, files,
  }, { citationLoaders: require("../scripts/helium.js").citationLoaders });
  assert.deepEqual(r.errors, []);
  const text = unlinked(r.html);
  assert.match(text, /<div>We follow <span class="citation">\(Alpha, 2000\)<\/span> and cite <span class="citation">\(Beta, 2001\)<\/span>\.<\/div>/);
  assert.match(text, /Body cites <span class="citation">\(Beta, 2001\)<\/span>\./);
  const bib = r.html.slice(r.html.indexOf('role="doc-bibliography"'));
  assert.ok(bib.indexOf("Alpha") < bib.indexOf("Beta"));
});

test("each work of a citation links to its entry", async () => {
  const bibliography = '<bibliography><layout><text variable="title"/></layout></bibliography>';
  const numbers = (attributes) => style("in-text", `<citation><layout ${attributes}><text variable="citation-number"/></layout></citation>`, bibliography);
  const cite = (key, text) => `<a class="xref xref-cite" href="#ref-${key}" role="doc-biblioref">${text}</a>`;
  const citations = async (css, source = "[@doe] [@doe; @roe]", references = [doe, roe]) => {
    const { linked: html, errors } = await render(source, { style: css, references });
    assert.deepEqual(errors, []);
    for (const [, id] of html.matchAll(/href="#(ref-[^"]*)"/g)) assert.ok(html.includes(`<div id="${id}">\n  <div class="csl-entry">`), id);
    return [...html.matchAll(/<span class="citation">(.*?)<\/span>/g)].map(([, text]) => text);
  };
  assert.deepEqual(await citations(undefined, "[@doe]"), [`(${cite("doe", "Doe")}, ${cite("doe", "2024")})`]);
  assert.deepEqual(await citations(numbers('vertical-align="sup" delimiter=","')),
    [`<sup>${cite("doe", 1)}</sup>`, `<sup>${cite("doe", 1)},${cite("roe", 2)}</sup>`]);
  // citeproc-js 2.5.0 does not call the hook for a number next to a bracket: if this fails after an update, the bug is
  // fixed, and the README and citations.js can say so
  const [one, two] = await citations(numbers('prefix="[" suffix="]" delimiter=","'));
  assert.equal(one, cite("doe", "[1]"));
  assert.equal(two, `[${cite("doe", 1)},2]`);
  assert.deepEqual(await citations(numbers('prefix="[" suffix="]"'), "[@a/b]", [{ ...doe, id: "a/b" }]), [cite("a_2Fb", "[1]")]);
});

test("a note links the title, and a style without a bibliography has no links", async () => {
  const layout = '<citation><layout suffix="."><group delimiter=", "><text variable="title"/><text variable="publisher"/><text variable="URL"/></group></layout></citation>';
  const references = [{ ...doe, title: "One", publisher: "P", URL: "https://a.test/x" }];
  const note = await render("A.[@doe]", { style: style("note", layout, '<bibliography><layout><text variable="title"/></layout></bibliography>'), references });
  assert.match(note.linked, /role="doc-footnote"[^>]*><a class="xref xref-cite" href="#ref-doe" role="doc-biblioref">One<\/a>, P, <a href="https:\/\/a.test\/x">/);
  const none = await render("A [@doe].", { style: style("in-text", layout), references });
  assert.doesNotMatch(none.linked, /xref-cite/);
});

test("a block with the id refs is the place of the bibliography, without a heading, as in Pandoc", async () => {
  const { html, linked, errors } = await render("See [@doe].\n\n# Works {.unnumbered}\n\n::: {#refs .small}\nBefore.\n:::\n\n# More {.appendix}\n\nText.\n\n::: {#refs}\n:::\n",
    { fields: "title: T\nreference-section-title: Other\n" });
  assert.deepEqual(errors, []);
  assert.match(html, /<h2 [^>]*id="works">Works<\/h2>\n<div (?=[^>]*id="refs")(?=[^>]*class="small bibliography")(?=[^>]*role="doc-bibliography")[^>]*>\n<p>Before\.<\/p>\n<div class="csl-bib-body[^]*Über das Lesen[^]*<\/div>\n<\/div>\n<section class="appendix"/);
  assert.equal(linked.match(/id="ref-doe"/g).length, 1, "a second block stays empty");
  assert.doesNotMatch(html, /Other|References/);
  assert.equal(html.match(/<div\b/g).length, html.match(/<\/div>/g).length);

  const nested = (await render(":::: outer\n::: {#refs}\n:::\nAfter.\n::::\n\n[@doe]\n")).html;
  assert.match(nested, /<div class="outer">\n<p class="head-only"><span class="head"><\/span><\/p>\n<div [^>]*id="refs"[^>]*>\n<div class="csl-bib-body[^]*<\/div>\n<\/div>\n<p>After\.<\/p>\n<\/div>/);

  const uncited = (await render("Text.\n\n::: {#refs}\n:::\n")).html;
  assert.match(uncited, /<div id="refs">\s*<\/div>/);
  assert.match((await render("[@doe]\n")).html, /<h2 id="bibliography">References<\/h2>[^]*<\/section>\n<\/main>/, "without a block it is at the end");
});
