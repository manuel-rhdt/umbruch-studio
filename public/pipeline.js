// The whole pipeline from a workspace to the HTML document that umbruch renders, the same function in the
// page and in the command line (scripts/helium.js):
//
//   { source, template, styleValues, files }  ->  { html, css, errors }
//
//   source        the Markdown of main.md, with its front matter
//   template      the style sheet (style.css) with its @settings
//   customCss     the custom CSS, with the styles made in the sidebar
//   styleValues   the values chosen for those settings
//   files         the workspace files as a Map from path (`assets/refs.bib`) to { contents }, the file
//                 as base64 (the form the page keeps them in, see workspace-assets.js)
//
// The stages are those of the README: the Markdown stage (markdown.js: { body_html, model }), the citations
// (citations.js), and the document and its style sheet (styles.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./markdown.js"), require("./citations.js"), require("./workspace-assets.js"), require("./styles.js"), require("./template.js"));
  } else {
    root.HeliumPipeline = factory(root.HeliumMarkdown, root.HeliumCitations, root.HeliumAssets, root.HeliumStyles, root.HeliumTemplate);
  }
})(typeof self !== "undefined" ? self : this, function (markdown, citationsModule, assets, styles, templates) {
  "use strict";

  // the title of the PDF: the front matter's, else the first heading, else the project name
  function documentTitle(meta, source, name) {
    const title = typeof meta?.title === "string" ? markdown.plainText(meta.title) : "";
    return title || markdown.headings(source)[0]?.text || name;
  }

  // the text of a workspace file, for citations.js
  const textReader = (files) => (path) => {
    const file = files.get(path);
    if (file) return new TextDecoder("utf-8", { fatal: true }).decode(assets.decode(file.contents));
  };

  // The shell: the HTML around the text. `template: assets/shell.html` in the front matter names a template
  // (template.js) that is given the variables of markdown.templateVariables; its partials are the other
  // `.html` files of its folder, and `header` (the title block) is built in unless the folder has a
  // `header.html`. Without `template`, or when it cannot be used (reported in `errors`), the default shell.
  function shell(parts, meta, files, errors) {
    if (meta.template == null) return markdown.assemble(parts);
    const path = typeof meta.template === "string" ? meta.template.replace(/^\.\//, "") : "";
    const read = textReader(files);
    let text;
    try {
      text = assets.validPath(path) ? read(path) : undefined;
    } catch {
      errors.push(`template: ${path} is not valid UTF-8 text; using the default shell`);
      return markdown.assemble(parts);
    }
    if (text === undefined) {
      errors.push(`template: ${path || String(meta.template)} not found (a file under assets/); using the default shell`);
      return markdown.assemble(parts);
    }
    const folder = path.slice(0, path.lastIndexOf("/") + 1);
    const partial = (name) => {
      const file = `${folder}${name}.html`;
      const found = assets.validPath(file) ? read(file) : undefined;
      if (found !== undefined) return { text: found, name: file };
      if (name === "header") return { html: markdown.headerHtml(parts) };
    };
    try {
      return templates.render(text, markdown.templateVariables(parts), { name: path, partial });
    } catch (error) {
      errors.push(`template: ${error.message}; using the default shell`);
      return markdown.assemble(parts);
    }
  }

  // `defaults: assets/defaults.yaml` (or a list of files, the first one winning) names YAML files of fields that
  // stand beneath the front matter: a field of the document replaces the field of the same name as a whole.
  // They are read before anything else, since they may name the bibliography, the style or the template.
  function applyDefaults(frontMatter, files) {
    const { meta, errors } = frontMatter;
    if (meta.defaults == null) return;
    const read = textReader(files);
    const names = Array.isArray(meta.defaults) ? meta.defaults : [meta.defaults];
    frontMatter.defaultsUsed = names.map(cleanPath).filter(Boolean);
    const merged = {};
    for (const entry of [...names].reverse()) {
      const path = typeof entry === "string" ? entry.replace(/^\.\//, "") : "";
      let text;
      try {
        text = assets.validPath(path) ? read(path) : undefined;
      } catch {
        errors.push(`defaults: ${path} is not valid UTF-8 text`);
        continue;
      }
      if (text === undefined) {
        errors.push(`defaults: ${path || String(entry)} not found (a file under assets/)`);
        continue;
      }
      const parsed = markdown.parseYamlMap(text, path);
      errors.push(...parsed.errors);
      delete parsed.meta.defaults; // no nesting
      Object.assign(merged, parsed.meta);
    }
    frontMatter.meta = { ...merged, ...meta };
  }

  const dedupe = (references) => {
    const seen = new Set();
    return references.filter(({ path, kind }) => !seen.has(`${kind} ${path}`) && seen.add(`${kind} ${path}`));
  };
  const listOf = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
  const cleanPath = (entry) => (typeof entry === "string" ? entry.replace(/^\.\//, "") : "");
  const LOCAL = (src) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(src);

  // `css: [assets/print.css]`: the style sheets of the document, appended after the base style sheet in order.
  // A relative `url(...)` of a sheet is read from the folder of that sheet and embedded when it is an image
  // of the workspace (the renderer takes no other files, see "Later" in the README).
  function documentCss(meta, files, errors, references, imageUrl) {
    const read = textReader(files);
    let css = "";
    for (const entry of listOf(meta.css)) {
      const path = cleanPath(entry);
      let text;
      try {
        text = assets.validPath(path) ? read(path) : undefined;
      } catch {
        errors.push(`css: ${path} is not valid UTF-8 text`);
        continue;
      }
      references.push({ path: path || String(entry), kind: "css", found: text !== undefined });
      if (text === undefined) {
        errors.push(`css: ${path || String(entry)} not found (a file under assets/)`);
        continue;
      }
      const folder = path.slice(0, path.lastIndexOf("/") + 1);
      text = text.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/g, (whole, a, b, c) => {
        const src = (a ?? b ?? c ?? "").trim();
        if (!src || !LOCAL(src)) return whole;
        let target;
        try {
          target = new URL(src, `http://x/${folder}`).pathname.slice(1);
          target = decodeURIComponent(target);
        } catch {
          return whole;
        }
        const data = imageUrl(target);
        references.push({ path: target, kind: "css url", found: files.has(target) });
        if (!files.has(target)) errors.push(`${path}: ${src} not found`);
        return data ? `url("${data}")` : whole;
      });
      css += `\n/* ${path} */\n${text}\n`;
    }
    return css;
  }

  // `options.stylesheetHref` links the style sheet instead of embedding it (the HTML export),
  // `options.linkFiles` links the images of the workspace instead of embedding them (the same),
  // `options.sourceLines` marks the blocks with their source lines (the GPU preview), and
  // `options.citationLoaders` replaces how citeproc-js, BibTeX and the CSL files are loaded (Node).
  // The problems of the document (front matter that is not valid YAML, citations) are returned as `errors`.
  async function build({ source, name, template, styleValues, markdownPreprocessing = true, completeHtml = !markdownPreprocessing, customCss = "", files = new Map() }, options = {}) {
    if (!markdownPreprocessing) {
      if (completeHtml) return { html: source, css: "", errors: [], references: [] };
      const output = styles.documentParts(`<main>
${source}
</main>
`, template, { ...styleValues },
        name, "en", options.stylesheetHref, "", customCss);
      return { ...output, errors: [], references: [] };
    }
    const imageUrl = (src) => {
      const url = assets.imageUrl(src, files);
      return url && options.linkFiles ? assets.href(decodeURIComponent(src).replace(/^\.\//, "")) : url;
    };
    const frontMatter = markdown.splitFrontMatter(source);
    applyDefaults(frontMatter, files);
    let citations;
    if (Object.hasOwn(frontMatter.meta, "bibliography")) {
      try {
        citations = await citationsModule.prepare(frontMatter.meta, textReader(files), options.citationLoaders);
      } catch (error) {
        frontMatter.errors.push(`citations: ${error.message}`);
      }
    }
    // every workspace file the document refers to, for the Files sidebar: { path, kind, found }
    const references = [];
    const parts = markdown.renderBody(source, {
      frontMatter,
      citations,
      sourceLines: Boolean(options.sourceLines),
      resolveImage: (src) => {
        const url = imageUrl(src);
        if (LOCAL(src)) {
          let path = src;
          try {
            path = decodeURIComponent(src).replace(/^\.\//, "");
          } catch {
            // keep the text as written
          }
          references.push({ path, kind: "image", found: url !== undefined });
        }
        return url;
      },
    });
    const { meta } = parts.model;
    const errors = [...parts.errors];
    const html = shell(parts, meta, files, errors);
    const extraCss = documentCss(meta, files, errors, references, imageUrl) + "\n";
    for (const [kind, entries] of [["template", listOf(meta.template)], ["defaults", listOf(frontMatter.defaultsUsed)],
      ["bibliography", listOf(meta.bibliography)], ["csl", listOf(meta.csl)]]) {
      for (const entry of entries) {
        const path = cleanPath(entry);
        if (path) references.push({ path, kind, found: files.has(path) });
      }
    }
    const lang = typeof meta.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/.test(meta.lang) ? meta.lang : "en";
    const output = styles.documentParts(html, template, { ...styleValues }, documentTitle(meta, source, name), lang, options.stylesheetHref, extraCss, customCss);
    const unique = dedupe(references);
    for (const { path, kind, found } of unique) if (kind === "image" && !found) errors.push(`image: ${path} not found`);
    return { ...output, errors, references: unique };
  }

  return { build, documentTitle };
});
