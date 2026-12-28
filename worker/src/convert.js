// From what was sent to the HTML that umbruch renders: `convert(kind, files, options)` resolves to
// { html, problems, failed } (see resources.js) or throws a BadRequest. Nothing here is specific to Cloudflare.
//
//   kind      "html" for a document in index.html, "markdown" for one in main.md, with the other files that the Studio
//             exports (template.html, style.css, custom.css, settings.json, assets/...)
//   files     a Map from path to bytes
//   options   { template, load, csl }: the id of a template, `load` of fetcher.js, and the files of public/csl as text
import citeproc from "citeproc";
import { Cite } from "@citation-js/core";
import "@citation-js/plugin-bibtex";
import "../../public/default-template.js";
import "../../public/templates/letter.js";
import "../../public/templates/article.js";
import "../../public/templates/report.js";
import "../../public/templates/book.js";
import "../../public/templates/slides.js";
import "../../public/templates/sheet.js";
import pipeline from "../../public/pipeline.js";
import workspace from "../../public/workspace.js";
import googleFonts from "../../public/google-fonts.js";
import { embed, toBase64 } from "./resources.js";

export class BadRequest extends Error {}

const TEXT_FILES = ["main.md", "template.html", "style.css", "settings.json", "custom.css"];
export const templateIds = () => globalThis.HELIUM_TEMPLATES.map(({ id }) => id);

function text(name, bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new BadRequest(`${name} is not UTF-8 text`);
  }
}

async function markdownToHtml(files, { template, load, csl }) {
  let changes;
  try {
    changes = workspace.parse(TEXT_FILES.filter((name) => files.has(name)).map((name) => ({ name, text: text(name, files.get(name)) })));
  } catch (error) {
    throw new BadRequest(error.message);
  }
  const id = template ?? changes.templateId ?? "default";
  const builtIn = globalThis.HELIUM_TEMPLATES.find((entry) => entry.id === id);
  if (!builtIn && template) throw new BadRequest(`there is no template ${template}; there are ${templateIds().join(", ")}`);
  const base = builtIn ?? globalThis.HELIUM_TEMPLATES.find((entry) => entry.id === "default");
  const { html, errors } = await pipeline.build({
    source: changes.source,
    name: changes.name ?? "Document",
    templateHtml: (template ? undefined : changes.templateHtml) ?? base.html,
    template: (template ? undefined : changes.template) ?? base.css,
    styleValues: changes.styleValues ?? {},
    markdownPreprocessing: changes.markdownPreprocessing ?? true,
    completeHtml: changes.completeHtml ?? changes.markdownPreprocessing === false,
    customCss: changes.customCss ?? "",
    files: new Map([...files].filter(([path]) => path.startsWith("assets/")).map(([path, bytes]) => [path, { contents: toBase64(bytes) }])),
  }, {
    linkFiles: true, // `embed` puts them in, with its limit
    citationLoaders: {
      loadCSL: async () => citeproc,
      loadBibtex: async () => (bibtex) => new Cite(bibtex).data,
      load: async (resource) => csl[resource] ?? new TextDecoder().decode((await load(resource, "text")).bytes),
    },
  });
  const fonts = await googleFonts.embed(html, { link: true });
  return { html: fonts.html, errors };
}

export async function convert(kind, files, options) {
  const main = kind === "markdown" ? "main.md" : "index.html";
  if (!files.get(main)?.length) throw new BadRequest(`the document is empty${files.size ? ` (there is no ${main})` : ""}`);
  const { html, errors } = kind === "markdown" ? await markdownToHtml(files, options) : { html: text(main, files.get(main)), errors: [] };
  const result = await embed(html, { files, load: options.load });
  return { ...result, problems: [...errors, ...result.problems] };
}
