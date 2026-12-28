// From what was sent to the HTML that umbruch renders: `convert(kind, files, options)` resolves to
// { html, problems, failed, originals } (see resources.js) or throws a BadRequest. Nothing here is specific to Cloudflare.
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
import frontMatter from "../../public/front-matter.js";
import { LoadError, problem, unique } from "./problems.js";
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

// Remembers which files were asked for
class SentFiles extends Map {
  used = new Set();
  get(path) {
    if (super.has(path)) this.used.add(path);
    return super.get(path);
  }
  has(path) {
    if (super.has(path)) this.used.add(path);
    return super.has(path);
  }
}

// The errors of the pipeline are text. `loadErrors` are what its loader ran into, by their message.
function pipelineProblem(message, loadErrors) {
  const missing = /^[\w. ]+: (.+) not found$/.exec(message) ?? /^citations: Workspace file (.+) is missing\.$/.exec(message);
  if (missing) return problem("file_missing", `${missing[1]}: it was not sent with the document`, { resource: missing[1] });
  const cause = [...loadErrors].find(([reason]) => message.includes(reason))?.[1];
  return cause ? problem(cause.code, message, { resource: cause.resource, retryable: cause.retryable }) : problem("document_error", message);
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
  const templateHtml = (template ? undefined : changes.templateHtml) ?? base.html;
  const markdownPreprocessing = changes.markdownPreprocessing ?? true;
  const loadErrors = new Map();
  const assets = new SentFiles([...files.entries()].filter(([path]) => path.startsWith("assets/")).map(([path, bytes]) => [path, { contents: toBase64(bytes) }]));
  const { html, errors } = await pipeline.build({
    source: changes.source,
    name: changes.name ?? "Document",
    templateHtml,
    template: (template ? undefined : changes.template) ?? base.css,
    styleValues: changes.styleValues ?? {},
    markdownPreprocessing,
    completeHtml: changes.completeHtml ?? changes.markdownPreprocessing === false,
    customCss: changes.customCss ?? "",
    files: assets,
  }, {
    linkFiles: true, // `embed` puts them in, with its limit
    sourceLines: true, // for overflow.js
    citationLoaders: {
      loadCSL: async () => citeproc,
      loadBibtex: async () => (bibtex) => new Cite(bibtex).data,
      load: async (resource) => {
        if (csl[resource]) return csl[resource];
        try {
          return new TextDecoder().decode((await load(resource, "text")).bytes);
        } catch (error) {
          if (error instanceof LoadError) loadErrors.set(error.message, Object.assign(error, { resource }));
          throw error;
        }
      },
    },
  });
  const fonts = await googleFonts.embed(html, { link: true });
  for (const path of assets.used) files.used.add(path);
  const unknown = markdownPreprocessing ? frontMatter.check(changes.source, templateHtml).unused : [];
  return {
    html: fonts.html,
    problems: [
      ...errors.map((message) => pipelineProblem(message, loadErrors)),
      ...unknown.map(({ name, meant }) => problem("unknown_field", `the template does not use the field \`${name}\`${meant ? `: \`${meant}\`?` : ""}`, { severity: "warning", resource: name })),
    ],
  };
}

export async function convert(kind, sent, options) {
  const files = new SentFiles(sent);
  const main = kind === "markdown" ? "main.md" : "index.html";
  if (!files.get(main)?.length) throw new BadRequest(`the document is empty${files.size ? ` (there is no ${main})` : ""}`);
  const { html, problems } = kind === "markdown" ? await markdownToHtml(files, options) : { html: text(main, files.get(main)), problems: [] };
  const result = await embed(html, { files, load: options.load });
  // (a cross-reference to nothing is an error of the pipeline already)
  const isKnown = ({ code, resource }) => code === "dead_link" && problems.some(({ message }) => message.endsWith(` ${resource.slice(1)}`));
  const unused = [...sent.keys()].filter((path) => !files.used.has(path)).map((path) => problem("unused_file", `${path}: the document does not use this file`, { severity: "warning", resource: path }));
  return { ...result, problems: unique([...problems, ...result.problems.filter((each) => !isKnown(each)), ...unused]) };
}
