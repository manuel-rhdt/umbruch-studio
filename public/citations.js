(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumCitations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const engineUrl = "https://cdn.jsdelivr.net/npm/citeproc@2.4.63/+esm";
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
      items.set(id, item);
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
      variableWrapper: true, // marks the output of every variable for the "@showid" of addLinks
    };
    const processor = new CSL.Engine(sys, withNarrativeAuthor(CSL, style), preferred, true);
    processor.setOutputFormat("html");
    addLinks(processor);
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

  // For a narrative citation, "Doe [3]", citeproc-js prints the citation of the style twice, once with nothing but
  // the author and once without. A style that cites by numbers or labels has no author in its citations, so the
  // first would be empty. citeproc-js takes the author from an <intext> element if there is one: such a style gets it.
  function withNarrativeAuthor(CSL, style) {
    const xml = CSL.setupXml(style);
    const seen = new Set();
    const printsNames = (node) => {
      if ([...xml.getNodesByName(node, "names")].length) return true;
      return [...xml.getNodesByName(node, "text")].some((text) => {
        const macro = xml.getAttributeValue(text, "macro");
        if (!macro || seen.has(macro)) return false;
        seen.add(macro);
        return [...xml.getNodesByName(xml.dataObj, "macro", macro)].some(printsNames);
      });
    };
    const layouts = [...xml.getNodesByName(xml.dataObj, "citation")].flatMap((node) => [...xml.getNodesByName(node, "layout")]);
    if (layouts.some(printsNames)) return style;
    const author = `<intext><layout><names variable="author">
      <name form="short" and="text" et-al-min="3" et-al-use-first="1"/>
      <substitute><names variable="editor"/><names variable="translator"/><text variable="title" form="short"/></substitute>
    </names></layout></intext>`;
    return style.replace(/<\/([\w-]+:)?style>(?![\s\S]*<\/(?:[\w-]+:)?style>)/, (end, prefix = "") =>
      author.replace(/<(\/?)/g, `<$1${prefix}`) + end);
  }

  // Links a citation to its entry in the bibliography, and a DOI or web address to its page, by the functions
  // that citeproc-js calls for its HTML. (Its own hook for this, wrapCitationEntry, drops the brackets of the style.)
  function addLinks(processor) {
    const { decorate } = processor.fun;
    // Called for each variable (the name, the year, the number) of a citation. A number that is alone in its
    // brackets has lost the `params`, but has the id of its item. The notes of a note style are references themselves.
    const linkCitations = processor.opt.xclass !== "note";
    decorate["@showid"].true = function (state, html) {
      const id = this.params?.itemData.id ?? this.id;
      if (!linkCitations || id == null || state.tmp.area !== "citation" || state.tmp.just_looking || state.tmp.suppress_decorations) return html;
      return html.includes("<a ") ? html : `${citationLink(id)}${html}</a>`;
    };
    // citeproc-js has "@DOI" for the values of DOI and URL alike
    processor.opt.development_extensions.wrap_url_and_doi = true;
    decorate["@DOI"].true = (state, html) => {
      const href = /^10\.\d/.test(html) ? `https://doi.org/${html}` : html;
      return /^https?:\/\/[^"'<>\s]+$/i.test(href) ? `<a href="${href}">${html}</a>` : html;
    };
  }

  // The key of a citation has only letters, digits and _.:/+- (CITE_KEY in markdown.js), so it needs no escaping.
  const citationLink = (id) => `<a class="xref xref-cite" href="#ref-${id}" role="doc-biblioref">`;

  // The links of one citation to the same entry become one: "Doe" and "2024" of "(Doe, 2024)", and all of the
  // narrative "Doe (2024)". Those to works that the style leaves out of the bibliography are removed.
  function joinLinks({ html, narrative, items }, entries) {
    const link = /<a class="xref xref-cite" href="#ref-([^"]*)" role="doc-biblioref">((?:(?!<\/?a\b).)*)<\/a>/gs;
    let joined = html.replace(link, (whole, id, text) => (entries.has(id) && !narrative ? whole : text));
    if (narrative && entries.has(items[0].id) && !joined.includes("<a ")) {
      return `${citationLink(items[0].id)}${joined}</a>`;
    }
    const adjacent = new RegExp(`(${link.source})([^<]*)<a class="xref xref-cite" href="#ref-\\2" role="doc-biblioref">`, "s");
    while (adjacent.test(joined)) joined = joined.replace(adjacent, (_, whole, id, text, between) => whole.slice(0, -"</a>".length) + between);
    return joined;
  }

  // Keep the formatting and classes produced by citeproc-js. Workspace data must not supply
  // arbitrary elements or attributes to the exported HTML.
  function safeMarkup(html) {
    return html.replace(/<[^>]*>|</g, (tag) => {
      if (/^<\/?(?:i|b|em|strong|sup|sub|span|div|a)>$/.test(tag)) return tag;
      if (/^<div class="csl-(?:entry|left-margin|right-inline|block|indent)"\s*>$/.test(tag)) return tag;
      if (/^<span style="(?:font-variant:\s*small-caps|font-style:\s*(?:normal|italic)|font-weight:\s*(?:normal|bold)|text-decoration:\s*(?:none|underline));?"\s*>$/.test(tag)) return tag;
      if (/^<a class="xref xref-cite" href="#ref-[\p{L}\p{N}_.:\/+-]+" role="doc-biblioref">$/u.test(tag)) return tag;
      if (/^<a href="https?:\/\/[^"'<>\s]+"\s*>$/i.test(tag)) return tag;
      return tag.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    });
  }

  // What citeproc-js prints for a part of a citation, or a whole one, that is empty.
  const EMPTY_PART = /\s*\[NO_PRINTED_FORM\]/g;
  const EMPTY = "[CSL STYLE ERROR: reference with no printed form.]";

  // One part of a narrative citation can be empty: a style without years has nothing after the author, a work without
  // an author only the year. If nothing at all is left, the citation stays as it was written.
  function withoutEmptyParts(cluster, empty) {
    let html = cluster.html.replace(EMPTY_PART, "").trim();
    // citeproc-js puts a space between the parts, but a raised number follows the author directly
    if (cluster.narrative) html = html.replace(/ (?=(?:<a [^>]*>)?<sup>)/, "");
    if (html && !html.includes(EMPTY)) return html;
    empty.add(cluster.raw);
    return cluster.raw;
  }

  function format(processor, items, clusters) {
    const history = [];
    const formatted = [];
    const missing = new Set();
    for (const cluster of clusters) {
      const unknown = cluster.items.filter(({ id }) => !items.has(id));
      if (unknown.length) {
        for (const { id } of unknown) missing.add(id);
        continue;
      }
      const citationID = String(history.length + 1);
      const citation = {
        citationID,
        citationItems: cluster.items,
        properties: { noteIndex: cluster.noteIndex, ...(cluster.narrative ? { mode: "composite" } : {}) },
      };
      const [, updates] = processor.processCitationCluster(citation, history, []);
      history.push([citationID, cluster.noteIndex]);
      formatted.push(cluster);
      for (const [index, html] of updates) formatted[index].html = html;
    }
    const errors = [...missing].map((id) => `citation: unknown key @${id}`);
    if (!history.length) return { bibliography: "", errors };
    const empty = new Set();
    for (const cluster of formatted) cluster.html = withoutEmptyParts(cluster, empty);
    errors.push(...[...empty].map((raw) => `citation: the style prints nothing for ${raw}`));
    const result = processor.makeBibliography();
    const [settings, entries] = result?.[1]?.length ? result : [{ entry_ids: [] }, []];
    const ids = settings.entry_ids.map(([id]) => String(id));
    for (const cluster of formatted) cluster.html = safeMarkup(joinLinks(cluster, new Set(ids)));
    if (!entries.length) return { bibliography: "", errors };
    const entryHtml = (entry, index) => safeMarkup(entry).replace('<div class="csl-entry"', `<div class="csl-entry" id="ref-${ids[index]}"`);
    const hanging = settings.hangingindent ? " csl-hanging-indent" : "";
    const align = settings["second-field-align"];
    const alignment = align === "flush" || align === "margin" ? ` csl-align-${align}` : "";
    const spacing = `--csl-label-width:${Math.max(1, Number(settings.maxoffset) || 0)}ch;--csl-entry-spacing:${Math.max(0, Number(settings.entryspacing) || 0)}em;line-height:${Math.max(1, Number(settings.linespacing) || 1)}`;
    const bibliography = `<div class="csl-bib-body${hanging}${alignment}" style="${spacing}">\n${entries.map(entryHtml).join("")}</div>\n`;
    return { bibliography, errors };
  }

  return { prepare };
});
