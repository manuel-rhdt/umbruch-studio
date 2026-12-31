// The whole pipeline from a workspace to the HTML document that umbruch renders, the same function in the
// page and in the command line (scripts/helium.js):
//
//   { source, templateHtml, template, styleValues, files }  ->  { html, css, errors }
//
//   source        the Markdown of main.md, with its front matter
//   templateHtml  the HTML of the template (template.html): what goes into <body>, see template.js
//   template      the style sheet of the template (style.css) with its @settings
//   customCss     the custom CSS, applied after the template
//   styleValues   values for those settings, from older versions; the custom CSS has them now, as custom properties
//   files         the workspace files as a Map from path (`assets/refs.bib`) to { contents }, the file
//                 as base64 (the form the page keeps them in, see workspace-assets.js)
//
// The stages are those of docs/pipeline.md: the Markdown stage (markdown.js: { body_html, model }), the citations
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

  // The content of <body>: the template with the fields of the front matter and the text (`$body$`). A template that
  // cannot be used is reported in `errors`, and the text stands alone.
  function fillTemplate(templateHtml, variables, errors) {
    const alone = `<main>\n${variables.body}</main>\n`;
    if (templateHtml == null) return alone;
    try {
      if (!templates.variables(templateHtml, "template.html").some(({ name }) => name === "body")) {
        errors.push("template.html does not place the text: it has no $body$");
        return alone;
      }
      return templates.render(templateHtml, variables, { name: "template.html" });
    } catch (error) {
      errors.push(error.message);
      return alone;
    }
  }

  const dedupe = (references) => {
    const seen = new Set();
    return references.filter(({ path, kind }) => !seen.has(`${kind} ${path}`) && seen.add(`${kind} ${path}`));
  };
  const listOf = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
  const cleanPath = (entry) => (typeof entry === "string" ? entry.replace(/^\.\//, "") : "");
  const LOCAL = (src) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(src);

  // The template and the custom CSS can name images of the workspace, by their path in the project
  // (`<img src="assets/logo.svg">`, `url(assets/logo.svg)`). `name` is the file in an error.
  function withImages(text, pattern, name, { files, errors, references, imageUrl }) {
    return String(text).replace(pattern, (whole, before, src, after) => {
      let path = src;
      try {
        path = decodeURIComponent(src).replace(/^\.\//, "");
      } catch {
        // keep the text as written
      }
      const found = files.has(path);
      references.push({ path, kind: name, found });
      if (!found) errors.push(`${name}: ${path} not found`);
      const url = imageUrl(src);
      return url ? `${before}${url}${after}` : whole;
    });
  }
  const CSS_URL = /(url\(\s*["']?)((?:\.\/)?assets\/[^"')\s]+)(["']?\s*\))/g;
  const HTML_SRC = /(<img\b[^>]*?\ssrc=")((?:\.\/)?assets\/[^"$]+)(")/g;

  // `options.stylesheetHref` links the style sheet instead of embedding it (the HTML export),
  // `options.linkFiles` links the images of the workspace instead of embedding them (the same),
  // `options.sourceLines` marks the blocks with their source lines (the GPU preview), and
  // `options.citationLoaders` replaces how citeproc-js, BibTeX and the CSL files are loaded (Node).
  // The problems of the document (front matter that is not valid YAML, citations) are returned as `errors`.
  async function build({ source, name, template, templateHtml, styleValues, markdownPreprocessing = true, completeHtml = !markdownPreprocessing, customCss = "", files = new Map() }, options = {}) {
    if (!markdownPreprocessing && completeHtml) return { html: source, css: "", errors: [], references: [] };
    const imageUrl = (src) => {
      const url = assets.imageUrl(src, files);
      return url && options.linkFiles ? assets.href(decodeURIComponent(src).replace(/^\.\//, "")) : url;
    };
    const errors = [];
    const references = []; // every workspace file the document refers to, for the Files sidebar: { path, kind, found }
    const finish = (variables, title, lang) => {
      const context = { files, errors, references, imageUrl };
      const html = fillTemplate(templateHtml == null ? templateHtml : withImages(templateHtml, HTML_SRC, "template.html", context), variables, errors);
      const output = styles.documentParts(html, withImages(template, CSS_URL, "style.css", context), { ...styleValues }, title, lang,
        options.stylesheetHref, `\n${withImages(customCss, CSS_URL, "custom.css", context)}`);
      errors.push(...output.errors);
      return { ...output, errors, references: dedupe(references) };
    };
    if (!markdownPreprocessing) return finish({ body: `${source}\n` }, name, "en");
    const frontMatter = markdown.splitFrontMatter(source);
    let citations;
    if (Object.hasOwn(frontMatter.meta, "bibliography")) {
      try {
        citations = await citationsModule.prepare(frontMatter.meta, textReader(files), options.citationLoaders);
      } catch (error) {
        frontMatter.errors.push(`citations: ${error.message}`);
      }
    }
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
    errors.push(...parts.errors);
    for (const kind of ["bibliography", "csl"]) {
      for (const entry of listOf(meta[kind])) {
        const path = cleanPath(entry);
        if (path) references.push({ path, kind, found: files.has(path) });
      }
    }
    const lang = typeof meta.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/.test(meta.lang) ? meta.lang : "en";
    for (const path of new Set(references.filter(({ kind, found }) => kind === "image" && !found).map(({ path }) => path))) errors.push(`image: ${path} not found`);
    return finish(markdown.templateVariables(parts), documentTitle(meta, source, name), lang);
  }

  return { build, documentTitle, fillTemplate };
});
