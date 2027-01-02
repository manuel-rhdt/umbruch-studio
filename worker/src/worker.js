// The PDF API: POST HTML or Markdown, get a PDF back. This file has what is specific to Cloudflare: the requests, the
// limits and the WebAssembly module. convert.js makes the HTML and loads what it names.
//
// src/pkg/ is filled by the deploy workflow (.github/workflows/worker.yml), which builds umbruch_wasm from umbruch.ref.
import init, { __wbg_reset_state, render } from "./pkg/umbruch_wasm.js";
import wasmModule from "./pkg/umbruch_wasm_bg.wasm";
import cslStyle from "../../public/csl/author-date.csl";
import locale from "../../public/csl/locales-en-US.xml";
import locales from "../../public/csl/locales.json";
import blocksCss from "../../public/styles/blocks.css";
import defaultCss from "../../public/styles/default.css";
import letterCss from "../../public/styles/letter.css";
import articleCss from "../../public/styles/article.css";
import reportCss from "../../public/styles/report.css";
import bookCss from "../../public/styles/book.css";
import slidesCss from "../../public/styles/slides.css";
import sheetCss from "../../public/styles/sheet.css";
import blankCss from "../../public/styles/blank.css";
import { BadRequest, convert, styleIds } from "./convert.js";
import { createFetcher, LIMITS, readAll } from "./fetcher.js";
import { engineProblems, unique } from "./problems.js";

const MAX_BODY = 10 * 1024 * 1024;
const MAX_WASM_MEMORY = 48 * 1024 * 1024; // it never shrinks, and a Worker has 128 MB for everything
const MAX_PROBLEMS = 200; // in an answer

// Files that never change: a commit of a repository or a version of a package, which is how the pipeline names its fonts
// and locales. Only they are cached. Everything else is asked for each time, so that a PDF never has yesterday's chart.
const PINNED = /^https:\/\/cdn\.jsdelivr\.net\/(?:gh\/[^/]+\/[^/@]+@[\da-f]{40}|npm\/[^/@]+@\d+\.\d+\.\d+)\//;
const cacheOf = (url) => (PINNED.test(url.href) ? { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 30 * 86400, "300-599": -1 } } } : { cache: "no-store" });

const styles = new Map(Object.entries({
  "blocks.css": blocksCss, "default.css": defaultCss, "letter.css": letterCss, "article.css": articleCss, "report.css": reportCss,
  "book.css": bookCss, "slides.css": slidesCss, "sheet.css": sheetCss, "blank.css": blankCss,
}));
const csl = { "csl/author-date.csl": cslStyle, "csl/locales-en-US.xml": locale, "csl/locales.json": JSON.stringify(locales) };

const help = (origin) => `umbruch: HTML or Markdown to PDF

POST UTF-8 HTML to / or UTF-8 Markdown to /markdown. No API key is needed.

  curl --fail-with-body ${origin}/ --data-binary @page.html -o page.pdf
  curl --fail-with-body ${origin}/markdown --data-binary @paper.md -o paper.pdf
  curl --fail-with-body "${origin}/markdown?style=article" --data-binary @paper.md -o paper.pdf

Styles for Markdown: ${styleIds.join(", ")}. A style is a CSS file: ?style=article does the same as
@import "article.css"; in the first line of custom.css (see below), and replaces that line if both are there.

Sending files with a document

Use multipart/form-data. The main field must be index.html for HTML or main.md for Markdown.
For each attachment, use its path in the document as the field name. Put Markdown attachments under assets/.

  curl --fail-with-body ${origin}/ -F index.html=@page.html -F logo.svg=@logo.svg -o page.pdf
  curl --fail-with-body ${origin}/markdown -F main.md=@paper.md -F assets/refs.bib=@refs.bib -o paper.pdf

For a project exported from https://app.umbruch.dev, unzip it and send the files to /markdown as separate fields:
main.md, custom.css, settings.json and any assets/ files. The other style sheets are needed only if you changed them.

custom.css is the style sheet of the document. It imports a style, one of the above or a CSS file that you send along,
sets its options, which are CSS variables, and can have any other rules:

  @import "article.css";
  :root { --size: 12pt; --font: "Lato", sans-serif; --margin-left: 30mm; --numbered: no; }

  curl --fail-with-body ${origin}/markdown -F main.md=@paper.md -F custom.css=@custom.css -o paper.pdf

Responses

Success: 200 application/pdf. Every image, font, style sheet and bibliography that the document names was loaded,
every character has a glyph, and every citation, cross-reference and formula was understood. The x-umbruch-pages
header gives the page count, x-umbruch-log the warnings, such as unsupported CSS; add -D - to any example above to
print the headers. A 200 does not mean that the layout is right: text that a box cuts off or a table that is wider
than the page is not noticed.

Something is missing: 422 application/json and no PDF. All problems are listed at once:

  { "error": "...", "code": "incomplete", "retryable": false, "problems": [
    { "code": "file_missing", "severity": "error", "message": "...", "resource": "logo.png" } ] }

If "retryable" is true, only downloads failed that may work a little later. Each has been tried ${LIMITS.pauses.length + 1} times.

Other errors are JSON with "error" and "code" too. If a request is rate-limited (429), check Retry-After before retrying.

Options, in the query

  strict=false   Return a PDF although something is missing, for drafts. x-umbruch-errors has the number of errors
                 and x-umbruch-log lists them first.
  network=off    Load nothing from the web: a web address of an image, font or style sheet is an error. For generated
                 documents, so that the result does not depend on other servers. Send the files along instead.
  style=...      See above.

An unknown option is an error.

Limits

The entire request body, including uploaded files, is limited to ${MAX_BODY >> 20} MiB. Remote images, fonts and style sheets
are fetched over HTTPS, up to ${LIMITS.files} files of ${LIMITS.fileBytes >> 20} MiB each and ${LIMITS.totalBytes >> 20} MiB total. JavaScript is not run.

This is a free service without any guarantee: it can be slow, change or stop. Documents are not stored, and neither
are the files they load from the web. To run umbruch yourself: https://github.com/manuel-rhdt/umbruch
`;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-expose-headers": "x-umbruch-pages, x-umbruch-errors, x-umbruch-log, retry-after",
};
const answer = (body, status, headers = {}) => new Response(body, { status, headers: { "cache-control": "no-store", ...CORS, ...headers } });
const plain = (text, status = 200) => answer(text, status, { "content-type": "text/plain; charset=utf-8" });
const failure = (code, error, status, { headers, ...more } = {}) => answer(`${JSON.stringify({ error, code, ...more })}\n`, status, { "content-type": "application/json", ...headers });

// The answer without a PDF, because of `errors`
function incomplete(problems, errors, reason) {
  const several = errors.length === 1 ? "1 problem" : `${errors.length} problems`;
  return failure(reason ? "render_failed" : "incomplete", reason ?? `the PDF would be incomplete: ${several}, the first is: ${errors[0].message}`, 422, {
    retryable: !reason && errors.every(({ retryable }) => retryable),
    problems: problems.slice(0, MAX_PROBLEMS),
  });
}

// The problems in a header, which can only have ASCII
const logHeader = (problems) => problems.map(({ code, message }) => `${code}: ${message}`).join(" | ").replace(/\s+/g, " ").replace(/[^\x20-\x7e]/g, "?").slice(0, 4000);

// Renders without a break, so that one engine is enough for the requests that a Worker has at the same time.
async function renderPdf(html) {
  const { memory } = await init({ module_or_path: wasmModule });
  try {
    const result = render(html);
    const { pdf, pages, log, error } = result;
    result.free();
    if (memory.buffer.byteLength > MAX_WASM_MEMORY) __wbg_reset_state();
    return { pdf, pages, log, error };
  } catch (error) {
    __wbg_reset_state(); // it cannot be used after a crash
    throw error;
  }
}

class TooLarge extends Error {}

// The files of a request, a Map from path to bytes
async function requestFiles(request, main) {
  const bytes = await readAll(request.body, (part, length) => {
    if (length > MAX_BODY) throw new TooLarge();
  });
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data/i.test(type)) return new Map(bytes.length ? [[main, bytes]] : []);
  let form;
  try {
    form = await new Response(bytes, { headers: { "content-type": type } }).formData();
  } catch {
    throw new BadRequest("the form data cannot be read");
  }
  const files = new Map();
  for (const [name, value] of form) {
    const path = name.replace(/^\.\//, "");
    if (files.has(path)) throw new BadRequest(`the file ${path} was sent twice`);
    files.set(path, typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(await value.arrayBuffer()));
  }
  return files;
}

// The options in the query. A mistake in one must not go unnoticed: `netwrok=off` would load things from the web.
function requestOptions(params, kind) {
  const allowed = { strict: ["true", "false"], network: ["on", "off"], ...(kind === "markdown" && { style: styleIds }) };
  const options = {};
  for (const [name, value] of params) {
    if (!Object.hasOwn(allowed, name)) throw new BadRequest(`there is no option ${name} here; there are ${Object.keys(allowed).join(", ")}`);
    if (Object.hasOwn(options, name)) throw new BadRequest(`the option ${name} is given twice`);
    if (!allowed[name].includes(value)) throw new BadRequest(`${name}=${value} is not possible; it can be ${allowed[name].join(", ")}`);
    options[name] = value;
  }
  return { strict: options.strict !== "false", network: options.network !== "off", style: options.style };
}

// Someone with IPv6 has a whole /64
const clientOf = (request) => {
  const address = request.headers.get("cf-connecting-ip") ?? "";
  return address.includes(":") ? address.split(":").slice(0, 4).join(":") : address;
};

export default {
  async fetch(request, env) {
    const { origin, hostname, pathname, searchParams } = new URL(request.url);
    const kind = { "/": "html", "/markdown": "markdown" }[pathname];
    if (request.method === "OPTIONS") return answer(null, 204);
    if (!kind) return failure("not_found", "not found: POST HTML to / or Markdown to /markdown", 404);
    if (request.method === "GET" || request.method === "HEAD") return plain(help(origin));
    if (request.method !== "POST") return failure("method_not_allowed", "use POST", 405, { headers: { allow: "GET, POST, OPTIONS" } });
    if (!(await env.RATE_LIMIT.limit({ key: clientOf(request) })).success) return failure("rate_limited", "too many requests, try again in a minute", 429, { headers: { "retry-after": "60" } });

    try {
      const { strict, network, style } = requestOptions(searchParams, kind);
      const files = await requestFiles(request, kind === "html" ? "index.html" : "main.md");
      const load = createFetcher({
        fetch: (url, options) => fetch(url, options),
        blockedHosts: [hostname],
        network,
        init: (url) => ({ headers: { "user-agent": `umbruch-pdf (+${origin})` }, ...cacheOf(url) }),
      });
      const converted = await convert(kind, files, { style, styles, load, csl });
      const { pdf, pages, log, error } = await renderPdf(converted.html);
      const found = unique([...converted.problems, ...engineProblems(log, converted)]);
      const errors = found.filter(({ severity }) => severity === "error");
      const problems = [...errors, ...found.filter(({ severity }) => severity !== "error")];
      if (error || (strict && errors.length)) return incomplete(problems, errors, error);
      return answer(pdf, 200, {
        "content-type": "application/pdf",
        "content-disposition": 'inline; filename="document.pdf"',
        "x-umbruch-pages": String(pages),
        "x-umbruch-errors": String(errors.length),
        ...(problems.length && { "x-umbruch-log": logHeader(problems) }),
      });
    } catch (error) {
      if (error instanceof BadRequest) return failure("bad_request", error.message, 400);
      if (error instanceof TooLarge) return failure("too_large", `the document is too large (${MAX_BODY >> 20} MB with its files)`, 413);
      console.error(error.stack);
      return failure("internal", "the document could not be rendered", 500);
    }
  },
};
