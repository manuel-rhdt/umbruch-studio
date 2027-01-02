// Export and import of the document. A project is a folder (exported as a .zip):
//
//   main.md         the text with its front matter
//   custom.css      the style sheet: an @import that chooses the style, and the rules of the document
//   book.css, ...   the styles that it imports, those of the Studio as well, so that the folder is complete
//   settings.json   the name, and what main.md is if it is not Markdown
//   assets/         images, the bibliography, a citation style
//   README.md       how to build it without the Studio
//
// The single .json file with all of it is only read.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./css-imports.js"), require("./styles.js"), require("./workspace-assets.js"));
  else root.HeliumWorkspace = factory(root.HeliumImports, root.HeliumStyles, root.HeliumAssets);
})(typeof self !== "undefined" ? self : this, function (imports, styles, assetsModule) {
  "use strict";

  const FORMAT = "helium-studio-workspace";
  const { isStyleFile } = assetsModule;
  const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  const README = `This is a project of Umbruch Studio (https://app.umbruch.dev), which can open it again with Import.

To build it on your computer, install the command line once, with Node.js 20 or newer:

    npm install -g github:manuel-rhdt/umbruch-studio

and then, in this folder:

    umbruch-studio . -o document.pdf --watch

This builds the PDF again after every change; without --watch it does so once. main.md is the text. custom.css chooses the
style in its first line, and your own rules go below it. The other style sheets here are what it imports; you can change
them as well.
More: https://github.com/manuel-rhdt/umbruch-studio#on-your-computer
`;

  const settings = (doc) => ({
    name: doc.name,
    ...(typeof doc.markdownPreprocessing === "boolean" && { markdownPreprocessing: doc.markdownPreprocessing }),
    ...(typeof doc.completeHtml === "boolean" && { completeHtml: doc.completeHtml }),
  });

  function serialize(doc, assets) {
    const attached = assets?.map(({ path, contents }) => ({ path, contents }))
      .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    return JSON.stringify({
      format: FORMAT, version: 2, ...settings(doc), source: doc.source, customCss: imports.complete(doc.customCss ?? ""),
      ...(attached && { assets: attached }),
    }, null, 2);
  }

  // the files of the document itself, by name
  const files = (doc) => ({
    "main.md": doc.source,
    "custom.css": imports.complete(doc.customCss ?? ""),
    "settings.json": `${JSON.stringify({ format: FORMAT, ...settings(doc) }, null, 2)}\n`,
  });

  // The files of the project folder: [{ name, data }]. `assets` is [{ path, data }], and `imported` are the files of
  // `resolve` in css-imports.js, of which those of the Studio are not among the assets.
  const projectFiles = (doc, assets = [], imported = []) => [
    ...Object.entries(files(doc)).map(([name, data]) => ({ name, data })),
    ...imported.filter(({ builtIn }) => builtIn).map(({ path, css }) => ({ name: path, data: css })),
    ...assets.map(({ path, data }) => ({ name: path, data })),
    { name: "README.md", data: README },
  ];

  // The project in the files of a .zip, whether its files are at the top or in a folder:
  // { changes, assets: [{ path, data }] }. Styles that are the same as those in `builtIn` are left out.
  function openProject(entries, builtIn = new Map()) {
    const main = entries.filter(({ name }) => /(^|\/)main\.md$/.test(name) && !name.startsWith("__MACOSX/"))
      .sort((a, b) => a.name.split("/").length - b.name.split("/").length)[0];
    if (!main) throw new Error("the .zip file has no main.md, so it is not a project");
    const folder = main.name.slice(0, -"main.md".length);
    const inside = entries.filter(({ name }) => name.startsWith(folder)).map(({ name, data }) => ({ name: name.slice(folder.length), data }));
    const textOf = (data) => new TextDecoder().decode(data);
    const changes = parse(["main.md", "settings.json", "custom.css"].flatMap((name) =>
      inside.filter((entry) => entry.name === name).map(({ data }) => ({ name, text: textOf(data) }))));
    // one that was changed can rely on the others, so they stay together
    const isBuiltIn = ({ name, data }) => builtIn.get(name.split("/").pop()) === textOf(data);
    const copies = inside.filter(({ name }) => builtIn.has(name.split("/").pop()) && assetsModule.validPath(name));
    const drop = copies.every(isBuiltIn) ? new Set(copies) : new Set();
    const assets = inside.filter((entry) => !drop.has(entry) && !entry.name.split("/").pop().startsWith(".") &&
      (entry.name.startsWith("assets/") || (isStyleFile(entry.name) && !(entry.name === "style.css" && changes.templateId))))
      .map(({ name, data }) => ({ path: name, data }));
    return { changes, assets };
  }

  // The changes to the document that importing the files makes; throws on a file that cannot be read. `sheets` are
  // style sheets other than custom.css: [{ path, text }]. What older versions wrote is in `templateId` and
  // `styleValues`, see `adopt`.
  function parse(list) {
    const changes = {};
    const sheets = [];
    for (const { name, text } of list) {
      if (/\.(md|markdown|qmd|txt)$/i.test(name)) changes.source = text;
      else if (/^custom\.css$/i.test(name)) changes.customCss = text;
      else if (isStyleFile(name)) sheets.push({ path: name, text });
      else if (/\.json$/i.test(name)) {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(`${name} is not valid JSON`);
        }
        if (!isObject(data) || !(data.format === FORMAT || ["templateId", "customCss"].some((key) => Object.hasOwn(data, key)))) {
          throw new Error(`${name} is not a Umbruch Studio workspace or settings file`);
        }
        for (const key of ["name", "templateId", "source"]) if (typeof data[key] === "string") changes[key] = data[key];
        if (isObject(data.styleValues)) changes.styleValues = data.styleValues;
        for (const key of ["markdownPreprocessing", "completeHtml"]) if (typeof data[key] === "boolean") changes[key] = data[key];
        if (typeof data.customCss === "string") changes.customCss ??= data.customCss;
        if (data.format === FORMAT && data.assets !== undefined) {
          if (!Array.isArray(data.assets) || data.assets.some((file) =>
            !isObject(file) || typeof file.path !== "string" || typeof file.contents !== "string")) {
            throw new Error(`${name} has invalid workspace files`);
          }
          changes.assets = data.assets;
        }
      } else throw new Error(`${name}: only .zip, .md, .css and .json files can be imported`);
    }
    return { ...changes, ...(sheets.length && { sheets }) };
  }

  // Older documents named a template, `templateId`, and had a copy of its HTML and CSS; the oldest kept the options
  // in `styleValues`. They get the @import of the style with that name, and the options as custom properties.
  function adopt(doc, builtIn) {
    const { templateId, styleValues, template, templateHtml, ...rest } = doc;
    if (templateId === undefined && styleValues === undefined) return rest;
    const file = builtIn.has(`${templateId}.css`) ? `${templateId}.css` : imports.DEFAULT;
    const customCss = imports.importsStyle(rest.customCss ?? "") ? rest.customCss : imports.choose(rest.customCss ?? "", file);
    return { ...rest, customCss: styleValues ? styles.adoptValues(builtIn.get(file), styleValues, customCss) : customCss };
  }

  return { serialize, files, projectFiles, openProject, parse, adopt };
});
