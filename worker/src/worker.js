// HTML → PDF: POST an HTML document, get application/pdf back.
//
// A plain Worker only gets 10 ms of CPU per request on the free plan, which no umbruch render
// fits into. A Durable Object gets 30 s (configurable to 5 min) on the same free plan, so the
// front door does nothing but forward the request to a singleton DO that owns the wasm engine.
//
// src/pkg/ is filled by the deploy workflow (.github/workflows/worker.yml), which builds
// umbruch_wasm from umbruch.ref.
import init, { render } from "./pkg/umbruch_wasm.js";
import wasmModule from "./pkg/umbruch_wasm_bg.wasm";

let booted;
function boot() {
  booted ??= init({ module_or_path: wasmModule });
  return booted;
}

const MAX_BODY = 25 * 1024 * 1024;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-expose-headers": "x-umbruch-ms, x-umbruch-pages",
};

export class RenderDO {
  async fetch(request) {
    await boot();
    const html = await request.text();
    if (!html.trim()) {
      return new Response(JSON.stringify({ error: "empty document" }), {
        status: 400, headers: { "content-type": "application/json" },
      });
    }
    const t = Date.now();
    const result = render(html);
    const ms = Date.now() - t;
    if (result.error) {
      return new Response(JSON.stringify({ error: result.error, log: result.log }), {
        status: 422, headers: { "content-type": "application/json", "x-umbruch-ms": String(ms) },
      });
    }
    const headers = {
      "content-type": "application/pdf",
      "content-disposition": 'inline; filename="document.pdf"',
      "cache-control": "no-store",
      "x-umbruch-ms": String(ms),
      "x-umbruch-pages": String(result.pages),
    };
    if (result.log) headers["x-umbruch-log"] = result.log.slice(0, 4000).replace(/[\r\n]+/g, " | ");
    return new Response(new Uint8Array(result.pdf), { headers });
  }
}

// The front door: one subrequest, no wasm of its own.
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (request.method !== "POST") {
      const status = request.method === "GET" || request.method === "HEAD" ? 200 : 405;
      return new Response("POST HTML to render a PDF.\n", {
        status, headers: { "content-type": "text/plain; charset=utf-8", ...CORS },
      });
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_BODY) {
      return new Response("document too large (limit 25 MiB)\n", {
        status: 413, headers: { "content-type": "text/plain; charset=utf-8", ...CORS },
      });
    }
    const stub = env.RENDER.get(env.RENDER.idFromName("singleton"));
    const response = await stub.fetch("https://do/render", {
      method: "POST",
      body: await request.text(),
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const out = new Response(response.body, response);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    return out;
  },
};
