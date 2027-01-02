// The whole pipeline from a workspace to the HTML document that umbruch renders, the same function in the
// page and in the command line (scripts/umbruch-studio.js):
//
//   { source, name, customCss, files }  ->  { html, css, errors }
//
//   source        the Markdown of main.md, with its front matter
//   customCss     the style sheet of the document: an `@import` that chooses a style, and rules of its own
//   files         the files of the document as a Map from path (`assets/refs.bib`) to { contents }, the file
//                 as base64 (the form the page keeps them in, see workspace-assets.js)
//
// The stages are those of docs/pipeline.md: the Markdown stage (markdown.js: { body_html, model }), the citations
// (citations.js), the HTML around them (structure.js), and the style sheet (css-imports.js and styles.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./markdown.js"), require("./citations.js"), require("./workspace-assets.js"), require("./styles.js"), require("./css-imports.js"), require("./structure.js"));
  } else {
    root.HeliumPipeline = factory(root.HeliumMarkdown, root.HeliumCitations, root.HeliumAssets, root.HeliumStyles, root.HeliumImports, root.HeliumStructure);
  }
})(typeof self !== "undefined" ? self : this, function (markdown, citationsModule, assets, styles, imports, structure) {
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

  // The style sheets of a document: see `resolve` in css-imports.js. `builtIn` are the styles of the Studio.
  const sheets = (customCss, files, builtIn) => imports.resolve(customCss, { read: textReader(files), builtIn });

  // What front-matter.js needs of them: the fields that the style shows, which are those of the first file that has a
  // list (a style comes before the one that it imports), and all the CSS
  const shownBy = ({ style, own, files }) => ({ fields: files.map(({ css }) => styles.describe(css).fields).find(Boolean), css: style + own });

  const dedupe = (references) => {
    const seen = new Set();
    return references.filter(({ path, kind }) => !seen.has(`${kind} ${path}`) && seen.add(`${kind} ${path}`));
  };
  const listOf = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
  const cleanPath = (entry) => (typeof entry === "string" ? entry.replace(/^\.\//, "") : "");
  const LOCAL = (src) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(src);

  // The style sheet can name files of the document, by their path: `url(assets/logo.svg)`, `url(assets/font.otf)`
  const CSS_URL = /(url\(\s*["']?)((?:\.\/)?assets\/[^"')\s]+)(["']?\s*\))/g;
  function withFiles(css, { files, errors, references, styleUrl }) {
    return css.replace(CSS_URL, (whole, before, src, after) => {
      let path = src;
      try {
        path = decodeURIComponent(src).replace(/^\.\//, "");
      } catch {
        // keep the text as written
      }
      const found = files.has(path);
      references.push({ path, kind: "custom.css", found });
      if (!found) errors.push(`custom.css: ${path} not found`);
      const url = styleUrl(src);
      return url ? `${before}${url}${after}` : whole;
    });
  }

  // `options.stylesheetHref` links the style sheet instead of embedding it (the HTML export),
  // `options.linkFiles` links the images of the workspace instead of embedding them (the same),
  // `options.sourceLines` marks the blocks with their source lines (the GPU preview), and
  // `options.citationLoaders` replaces how citeproc-js, BibTeX and the CSL files are loaded (Node).
  // `options.styles` are the styles of the Studio, a Map from file name to text (style-library.js).
  // The problems of the document (front matter that is not valid YAML, citations) are returned as `errors`.
  async function build({ source, name, markdownPreprocessing = true, completeHtml = !markdownPreprocessing, customCss = "", files = new Map() }, options = {}) {
    if (!markdownPreprocessing && completeHtml) return { html: source, css: "", errors: [], references: [] };
    const address = (src, url) => (url && options.linkFiles ? assets.href(decodeURIComponent(src).replace(/^\.\//, "")) : url);
    const imageUrl = (src) => address(src, assets.imageUrl(src, files));
    const styleUrl = (src) => address(src, assets.styleUrl(src, files));
    const errors = [];
    const references = []; // every workspace file the document refers to, for the Files sidebar: { path, kind, found }
    const finish = (variables, title, lang) => {
      const context = { files, errors, references, styleUrl };
      const resolved = sheets(customCss, files, options.styles);
      const { style, own } = resolved;
      errors.push(...resolved.errors);
      const output = styles.documentParts(structure.page(variables), withFiles(style, context), withFiles(own, context), title, lang, options.stylesheetHref);
      errors.push(...output.errors);
      return { ...output, errors, references: dedupe(references), style: shownBy(resolved) };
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
    return finish(markdown.pageVariables(parts), documentTitle(meta, source, name), lang);
  }

  return { build, documentTitle, sheets, shownBy };
});
