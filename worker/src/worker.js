// The PDF API: POST HTML or Markdown, get a PDF back. This file has what is specific to Cloudflare: the requests, the
// limits and the WebAssembly module. convert.js makes the HTML and loads what it names.
//
// src/pkg/ is filled by the deploy workflow (.github/workflows/worker.yml), which builds umbruch_wasm from umbruch.ref.
import init, { __wbg_reset_state, render } from "./pkg/umbruch_wasm.js";
import wasmModule from "./pkg/umbruch_wasm_bg.wasm";
import style from "../../public/csl/author-date.csl";
import locale from "../../public/csl/locales-en-US.xml";
import locales from "../../public/csl/locales.json";
import { BadRequest, convert, templateIds } from "./convert.js";
import { createFetcher, LIMITS, readAll } from "./fetcher.js";

const MAX_BODY = 10 * 1024 * 1024;
const MAX_WASM_MEMORY = 48 * 1024 * 1024; // it never shrinks, and a Worker has 128 MB for everything
const CACHE_SECONDS = 3600;

const csl = { "csl/author-date.csl": style, "csl/locales-en-US.xml": locale, "csl/locales.json": JSON.stringify(locales) };

const help = (origin) => `umbruch: HTML or Markdown to PDF

POST UTF-8 HTML to / or UTF-8 Markdown to /markdown. No API key is needed.

  curl --fail-with-body ${origin}/ --data-binary @page.html -o page.pdf
  curl --fail-with-body ${origin}/markdown --data-binary @paper.md -o paper.pdf
  curl --fail-with-body "${origin}/markdown?template=article" --data-binary @paper.md -o paper.pdf

Markdown templates: ${templateIds().join(", ")}. If neither the query nor the project selects
one, the default template is used. On /markdown, ?template= overrides the project's template.

Sending files with a document

Use multipart/form-data. The main field must be index.html for HTML or main.md for Markdown.
For each attachment, use its path in the document as the field name. Put Markdown attachments under assets/.

  curl --fail-with-body ${origin}/ -F index.html=@page.html -F logo.svg=@logo.svg -o page.pdf
  curl --fail-with-body ${origin}/markdown -F main.md=@paper.md -F assets/refs.bib=@refs.bib -o paper.pdf

For a project exported from https://app.umbruch.dev, unzip it and send the files to /markdown as separate fields:
main.md, template.html (layout), style.css (template styles), custom.css (extra styles, if present),
settings.json (Studio settings) and any assets/ files. Keep the exported settings.json as-is.

Responses

Success: 200 application/pdf. The x-umbruch-pages header gives the page count. A PDF may still be returned
when an image, font or bibliography could not be loaded. Check x-umbruch-log for warnings; add -D - to any
example above to print the headers without mixing them into the PDF.

API errors return JSON with an error field. If a request is rate-limited (429), check Retry-After before retrying.

Limits

The entire request body, including uploaded files, is limited to ${MAX_BODY >> 20} MiB. Remote images, fonts and style sheets
are fetched over HTTPS, up to ${LIMITS.files} files of ${LIMITS.fileBytes >> 20} MiB each and ${LIMITS.totalBytes >> 20} MiB total. JavaScript is not run.

This is a free service without any guarantee: it can be slow, change or stop. Documents are not stored. Files from the
web are kept in a cache for a while. To run umbruch yourself: https://github.com/manuel-rhdt/umbruch
`;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-expose-headers": "x-umbruch-pages, x-umbruch-log, retry-after",
};
const answer = (body, status, headers = {}) => new Response(body, { status, headers: { "cache-control": "no-store", ...CORS, ...headers } });
const plain = (text, status = 200) => answer(text, status, { "content-type": "text/plain; charset=utf-8" });
const failure = (error, status, headers) => answer(`${JSON.stringify({ error })}\n`, status, { "content-type": "application/json", ...headers });

// The warnings in a header, which can only have ASCII
const logHeader = (lines) => lines.join(" | ").replace(/\s+/g, " ").replace(/[^\x20-\x7e]/g, "?").slice(0, 4000);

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
  for (const [path, value] of form) files.set(path.replace(/^\.\//, ""), typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(await value.arrayBuffer()));
  return files;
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
    if (!kind) return failure("not found: POST HTML to / or Markdown to /markdown", 404);
    if (request.method === "GET" || request.method === "HEAD") return plain(help(origin));
    if (request.method !== "POST") return failure("use POST", 405, { allow: "GET, POST, OPTIONS" });
    if (!(await env.RATE_LIMIT.limit({ key: clientOf(request) })).success) return failure("too many requests, try again in a minute", 429, { "retry-after": "60" });

    try {
      const files = await requestFiles(request, kind === "html" ? "index.html" : "main.md");
      const load = createFetcher({
        fetch: (url, options) => fetch(url, options),
        blockedHosts: [hostname],
        init: {
          headers: { "user-agent": `umbruch-pdf (+${origin})` },
          cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": CACHE_SECONDS, "300-599": 0 } },
        },
      });
      const { html, problems, failed } = await convert(kind, files, { template: searchParams.get("template") ?? undefined, load, csl });
      const { pdf, pages, log, error } = await renderPdf(html);
      if (error) return failure(error, 422);
      // umbruch says about what was not loaded that it never loads anything
      const lines = log.split("\n").filter((line) => line && !failed.some((reference) => line.includes(`\`${reference}\``)));
      return answer(pdf, 200, {
        "content-type": "application/pdf",
        "content-disposition": 'inline; filename="document.pdf"',
        "x-umbruch-pages": String(pages),
        ...(problems.length + lines.length && { "x-umbruch-log": logHeader([...problems, ...lines]) }),
      });
    } catch (error) {
      if (error instanceof BadRequest) return failure(error.message, 400);
      if (error instanceof TooLarge) return failure(`the document is too large (${MAX_BODY >> 20} MB with its files)`, 413);
      console.error(error.stack);
      return failure("the document could not be rendered", 500);
    }
  },
};
