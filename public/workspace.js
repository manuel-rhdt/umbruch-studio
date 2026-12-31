// Export and import of the document. A project is a folder (exported as a .zip): main.md, template.html and style.css (the
// template), custom.css, settings.json and assets/. The single .json file with all of it is only read.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumWorkspace = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FORMAT = "helium-studio-workspace";
  const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  const settings = (doc) => ({ name: doc.name, templateId: doc.templateId,
    ...(doc.styleValues && { styleValues: doc.styleValues }), // (only older versions had them)
    ...(typeof doc.markdownPreprocessing === "boolean" && { markdownPreprocessing: doc.markdownPreprocessing }),
    ...(typeof doc.completeHtml === "boolean" && { completeHtml: doc.completeHtml }),
    ...(typeof doc.customCss === "string" && { customCss: doc.customCss }) });

  function serialize(doc, assets) {
    const attached = assets?.map(({ path, contents }) => ({ path, contents }))
      .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    return JSON.stringify({
      format: FORMAT, version: 1, ...settings(doc), source: doc.source, templateHtml: doc.templateHtml, template: doc.template,
      ...(attached && { assets: attached }),
    }, null, 2);
  }

  const files = (doc) => ({
    "main.md": doc.source,
    "template.html": doc.templateHtml,
    "style.css": doc.template,
    "settings.json": JSON.stringify(settings(doc), null, 2),
    "workspace.json": serialize(doc),
  });

  // the files of the project folder: [{ name, data }]; `assets` is [{ path, data }]
  function projectFiles(doc, assets = []) {
    const { customCss, ...rest } = settings(doc);
    return [
      { name: "main.md", data: doc.source },
      { name: "template.html", data: doc.templateHtml },
      { name: "style.css", data: doc.template },
      ...(customCss?.trim() ? [{ name: "custom.css", data: customCss }] : []),
      { name: "settings.json", data: `${JSON.stringify(rest, null, 2)}\n` },
      ...assets.map(({ path, data }) => ({ name: path, data })),
    ];
  }

  // The project in the files of a .zip, whether its files are at the top or in a folder:
  // { changes, assets: [{ path, data }] }
  function openProject(entries) {
    const main = entries.filter(({ name }) => /(^|\/)main\.md$/.test(name) && !name.startsWith("__MACOSX/"))
      .sort((a, b) => a.name.split("/").length - b.name.split("/").length)[0];
    if (!main) throw new Error("the .zip file has no main.md, so it is not a project");
    const folder = main.name.slice(0, -"main.md".length);
    const inside = entries.filter(({ name }) => name.startsWith(folder)).map(({ name, data }) => ({ name: name.slice(folder.length), data }));
    const texts = ["main.md", "template.html", "style.css", "settings.json", "custom.css"].flatMap((name) =>
      inside.filter((entry) => entry.name === name).map(({ data }) => ({ name, text: new TextDecoder().decode(data) })));
    const assets = inside.filter(({ name }) => name.startsWith("assets/") && !name.split("/").pop().startsWith("."))
      .map(({ name, data }) => ({ path: name, data }));
    return { changes: parse(texts), assets };
  }

  // The changes to the document that importing the files makes; throws on a file that cannot be read.
  function parse(list, { cssAsCustom = false } = {}) {
    const changes = {};
    // next to the other files of a project, style.css is the style sheet of the template
    const ofProject = list.some(({ name }) => /^(?:settings\.json|template\.html)$/i.test(name));
    for (const { name, text } of list) {
      if (/\.(md|markdown|qmd|txt)$/i.test(name)) changes.source = text;
      else if (/^template\.html$/i.test(name)) changes.templateHtml = text;
      else if (/^custom\.css$/i.test(name)) changes.customCss = text;
      else if (/\.css$/i.test(name)) changes[cssAsCustom && !(ofProject && /^style\.css$/i.test(name)) ? "customCss" : "template"] = text;
      else if (/\.json$/i.test(name)) {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(`${name} is not valid JSON`);
        }
        if (!isObject(data) || !(data.format === FORMAT || ["templateId", "styleValues", "customCss"].some((key) => Object.hasOwn(data, key)))) {
          throw new Error(`${name} is not a Umbruch Studio workspace or settings file`);
        }
        for (const key of ["name", "templateId", "source", "templateHtml", "template"]) if (typeof data[key] === "string") changes[key] = data[key];
        if (isObject(data.styleValues)) changes.styleValues = data.styleValues;
        if (typeof data.markdownPreprocessing === "boolean") changes.markdownPreprocessing = data.markdownPreprocessing;
        if (typeof data.completeHtml === "boolean") changes.completeHtml = data.completeHtml;
        if (typeof data.customCss === "string") changes.customCss = data.customCss;
        if (data.format === FORMAT && data.assets !== undefined) {
          if (!Array.isArray(data.assets) || data.assets.some((file) =>
            !isObject(file) || typeof file.path !== "string" || typeof file.contents !== "string")) {
            throw new Error(`${name} has invalid workspace files`);
          }
          changes.assets = data.assets;
        }
      } else throw new Error(`${name}: only .zip, .md, .css and .json files and template.html can be imported`);
    }
    return changes;
  }

  return { serialize, files, projectFiles, openProject, parse };
});
