// The styles that come with the Studio, styles/*.css, and an example document for each, examples/<id>/, which is a
// project folder like the exported ones. The page loads them with `fetched`, and Node with `fromFolder`.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./styles.js"));
  else root.HeliumLibrary = factory(root.HeliumStyles);
})(typeof self !== "undefined" ? self : this, function (styles) {
  "use strict";

  const IDS = ["default", "letter", "article", "report", "book", "slides", "sheet", "blank"];
  const STYLE_FILES = [...IDS.map((id) => `${id}.css`), "blocks.css"]; // blocks.css is what the others import
  const EXAMPLE_ASSETS = { article: ["assets/example.bib", "assets/example-pipeline.svg"] };

  // { files, styles, examples }, from `styleFiles`, a Map from file name to text, and `examples`, by id:
  //   files      `styleFiles`
  //   styles     [{ id, file, name, description, fields }]
  //   examples   by id: { source, customCss, assets: { path: text } }
  const create = (styleFiles, examples = {}) => ({
    files: styleFiles,
    styles: IDS.map((id) => ({ id, file: `${id}.css`, ...styles.describe(styleFiles.get(`${id}.css`)) })),
    examples,
  });

  // `read(path)` gives a promise of the text of a file of public/
  async function load(read) {
    const entries = (paths, at) => Promise.all(paths.map(async (path) => [path, await read(`${at}/${path}`)]));
    const [styleFiles, examples] = await Promise.all([
      entries(STYLE_FILES, "styles"),
      Promise.all(IDS.map(async (id) => {
        const [[, source], [, customCss], ...assets] = await entries(["main.md", "custom.css", ...(EXAMPLE_ASSETS[id] ?? [])], `examples/${id}`);
        return [id, { source, customCss, assets: Object.fromEntries(assets) }];
      })),
    ]);
    return create(new Map(styleFiles), Object.fromEntries(examples));
  }

  const fetched = () => load(async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path} could not be loaded (HTTP ${response.status})`);
    return response.text();
  });

  function fromFolder(folder) {
    const { readFileSync } = require("node:fs");
    const read = (path) => readFileSync(`${folder}/${path}`, "utf8");
    const texts = (paths, at) => paths.map((path) => [path, read(`${at}/${path}`)]);
    return create(new Map(texts(STYLE_FILES, "styles")), Object.fromEntries(IDS.map((id) => [id, {
      source: read(`examples/${id}/main.md`),
      customCss: read(`examples/${id}/custom.css`),
      assets: Object.fromEntries(texts(EXAMPLE_ASSETS[id] ?? [], `examples/${id}`)),
    }])));
  }

  return { IDS, STYLE_FILES, create, fetched, fromFolder };
});
