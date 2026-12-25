(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumCitations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const engineUrl = "https://cdn.jsdelivr.net/npm/citeproc@2.5.0/+esm";
  const localeUrl = "https://cdn.jsdelivr.net/gh/citation-style-language/locales@1d8cae8dcf374f0afc637d4b2085ccba99efde97";
  // BibTeX is converted to CSL JSON by citation-js, loaded only for a document with a .bib bibliography
  const bibtexUrls = [
    "https://cdn.jsdelivr.net/npm/@citation-js/core@0.9.0/+esm",
    "https://cdn.jsdelivr.net/npm/@citation-js/plugin-bibtex@0.9.0/+esm",
  ];
  const fallbackLocale = "en-US";
  const resources = new Map();
  let engine;
  let bibtex;

  function loadEngine() {
    return engine ??= import(engineUrl).then((module) => module.default).catch((error) => {
      engine = undefined;
      throw error;
    });
  }

  // resolves to a function from BibTeX text to an array of CSL JSON items
  function loadBibtex() {
    return bibtex ??= (async () => {
      const { Cite } = await import(bibtexUrls[0]);
      await import(bibtexUrls[1]); // registers the BibTeX format with the Cite above
      return (text) => new Cite(text).data;
    })().catch((error) => {
      bibtex = undefined;
      throw error;
    });
  }

  function loadResource(path) {
    if (!resources.has(path)) {
      resources.set(path, fetch(path, { referrerPolicy: "no-referrer" }).then((response) => {
        if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`);
        return response.text();
      }).catch((error) => {
        resources.delete(path);
        throw error;
      }));
    }
    return resources.get(path);
  }

  function localeFor(tag, catalog) {
    let locale;
    try {
      locale = new Intl.Locale(tag?.trim().replace(/_/g, "-"));
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError) return fallbackLocale;
      throw error;
    }
    const candidates = [
      locale.baseName,
      locale.script && locale.maximize().baseName,
      locale.region && `${locale.language}-${locale.region}`,
      catalog["primary-dialects"][locale.language],
    ];
    return candidates.find((id) => id && Object.hasOwn(catalog["language-names"], id)) ?? fallbackLocale;
  }

  async function loadLocales(CSL, style, language, load) {
    const catalog = JSON.parse(await load("csl/locales.json"));
    const xml = CSL.setupXml(style);
    const styleLocale = xml.getAttributeValue(xml.dataObj, "default-locale");
    const preferred = localeFor(styleLocale || language, catalog);
    const required = new Set([fallbackLocale, preferred]);
    const add = (tag) => {
      const { best, base } = CSL.localeResolve(CSL.normalizeLocaleStr(tag));
      required.add(localeFor(best, catalog));
      required.add(localeFor(base, catalog));
    };
    add(preferred);
    for (const name of ["layout", "if", "else-if", "condition"]) {
      for (const node of xml.getNodesByName(xml.dataObj, name)) {
        const tags = xml.getAttributeValue(node, "locale");
        for (const tag of tags.trim().split(/\s+/).filter(Boolean)) add(tag);
      }
    }
    const locales = new Map(await Promise.all([...required].map(async (id) => [
      id, await load(`${id === fallbackLocale ? "csl" : localeUrl}/locales-${id}.xml`),
    ])));
    return { preferred, retrieveLocale: (tag) => locales.get(localeFor(tag, catalog)) ?? false };
  }

  function workspaceText(readFile, path, field) {
    if (typeof path !== "string" || !path.startsWith("assets/")) {
      throw new Error(`${field} must name a workspace file under assets/.`);
    }
    const text = readFile(path);
    if (text == null) throw new Error(`Workspace file ${path} is missing.`);
    return text;
  }

  // The bibliography as CSL JSON: a .json file as it is, a .bib file converted from BibTeX.
  async function bibliographyData(path, text, loadBibtexParser) {
    if (/\.bib(?:tex)?$/i.test(path)) {
      const parse = await loadBibtexParser();
      try {
        return parse(text);
      } catch (error) {
        throw new Error(`${path} is not valid BibTeX (${error.message}).`);
      }
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(`${path} is not valid JSON (${error.message}).`);
    }
  }

  // CSL JSON allows numbers in fields such as `volume`, but citeproc-js expects text, for example where a style sorts
  // by the volume. The numbers inside dates stay numbers.
  function withTextFields(item) {
    return Object.fromEntries(Object.entries(item).map(([field, value]) => [field, typeof value === "number" ? String(value) : value]));
  }

  // The id of an entry in the bibliography, from the citation key.
  const entryId = (key) => `ref-${encodeURIComponent(key).replace(/[%'()*!~]/g, "_")}`;
  const linkTo = (key, html) => `<a class="xref xref-cite" href="#${entryId(key)}" role="doc-biblioref">${html}</a>`;

  // The hook of citeproc-js for each variable that a style prints. In a citation it links to the entry of the work.
  // A note has much of the entry in it, so there only the title is a link.
  function linkVariable({ context, xclass, itemData, variableNames }, before, html, after) {
    const linked = context === "citation" && html && !/<a\b/.test(html) &&
      (xclass === "note" ? /^title/.test(variableNames[0]) : !["DOI", "URL"].includes(variableNames[0]));
    return before + (linked ? linkTo(itemData.id, html) : html) + after;
  }

  async function prepare(meta, readFile, { loadCSL = loadEngine, load = loadResource, loadBibtex: loadBibtexParser = loadBibtex } = {}) {
    const entries = await bibliographyData(meta.bibliography, workspaceText(readFile, meta.bibliography, "bibliography"), loadBibtexParser);
    const items = new Map();
    for (const item of bibliographyItems(entries)) {
      if (!item || !["string", "number"].includes(typeof item.id) || !String(item.id).trim() ||
          typeof item.type !== "string" || !item.type.trim()) {
        throw new Error("Every CSL JSON reference needs an id and type.");
      }
      const id = String(item.id);
      if (items.has(id)) throw new Error(`Duplicate citation key ${id}.`);
      items.set(id, withTextFields(item));
    }

    const style = meta.csl == null ? await load("csl/author-date.csl") : workspaceText(readFile, meta.csl, "csl");
    if (!/<(?:[\w-]+:)?citation(?:\s|>)/.test(style)) {
      throw new Error("Choose an independent CSL style that defines citations.");
    }
    const language = typeof meta.lang === "string" ? meta.lang : undefined;
    const CSL = await loadCSL();
    const { preferred, retrieveLocale } = await loadLocales(CSL, style, language, load);

    const sys = {
      retrieveItem: (id) => structuredClone(items.get(id)),
      retrieveLocale,
      variableWrapper: linkVariable,
    };
    if (!/<(?:[\w-]+:)?bibliography(?:\s|>)/.test(style)) delete sys.variableWrapper; // nothing to link to
    const processor = new CSL.Engine(sys, style, preferred, true);
    processor.setOutputFormat("html");
    processor.opt.development_extensions.wrap_url_and_doi = true; // links DOIs and web addresses
    const term = processor.getTerm("reference", "long", 1) || "references";
    return {
      has: (id) => items.has(id),
      noteStyle: processor.opt.xclass === "note",
      heading: term[0].toLocaleUpperCase(preferred) + term.slice(1),
      format: (clusters) => format(processor, items, clusters),
    };
  }

  function bibliographyItems(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    throw new Error("The bibliography must be a BibTeX file, a CSL JSON array or an object with an items array.");
  }

  // The HTML of citeproc-js is used as it is, with links from its hook (linkVariable). The hook is not called for a
  // number next to a bracket of the style, `[1]` (a bug of citeproc-js 2.5.0). A citation of one work without a link gets
  // one around it; in one of several works such a number has none. citeproc-js has escaped the texts of the bibliography and of the style.
  function format(processor, items, clusters) {
    const missing = new Set();
    const known = clusters.filter((cluster) => {
      const unknown = cluster.items.filter(({ id }) => !items.has(id));
      for (const { id } of unknown) missing.add(id);
      return !unknown.length;
    });
    const citations = known.map((cluster, index) => ({
      citationID: String(index + 1),
      citationItems: cluster.items,
      properties: { noteIndex: cluster.noteIndex },
    }));
    const errors = [...missing].map((id) => `citation: unknown key @${id}`);
    if (!known.length) return { bibliography: "", errors };
    processor.rebuildProcessorState(citations, "html").forEach(([, , html], index) => {
      const { items: cited } = known[index];
      known[index].html = processor.sys.variableWrapper && cited.length === 1 && !/<a\b/.test(html) ? linkTo(cited[0].id, html) : html;
    });
    const result = processor.makeBibliography();
    if (!result?.[1]?.length) return { bibliography: "", errors };
    const [settings, entries] = result;
    const targets = entries.map((html, index) => `<div id="${entryId(settings.entry_ids[index][0])}">\n${html}</div>\n`);
    const hanging = settings.hangingindent ? " csl-hanging-indent" : "";
    const align = settings["second-field-align"];
    const alignment = align === "flush" || align === "margin" ? ` csl-align-${align}` : "";
    const spacing = `--csl-label-width:${Math.max(1, Number(settings.maxoffset) || 0)}ch;--csl-entry-spacing:${Math.max(0, Number(settings.entryspacing) || 0)}em;line-height:${Math.max(1, Number(settings.linespacing) || 1)}`;
    const bibliography = `<div class="csl-bib-body${hanging}${alignment}" style="${spacing}">\n${targets.join("")}</div>\n`;
    return { bibliography, errors };
  }

  return { prepare };
});
