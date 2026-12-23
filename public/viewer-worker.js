// The worker that holds the document: umbruch lays it out and paints its pages here (CpuViewer, see viewer/),
// so that neither blocks the page. Used through viewer.js. Requests are answered in order:
//
//   { method: "start" }                                      loads the module ahead of the first document
//   { id, method: "load", html }                             ->  { pages, sizes, blocks, links, log, ms }
//   { id, method: "paint", index, scale, x, y, width, height }  ->  { bitmap, ms }
//   { id, method: "text", index }                            ->  { runs, code }  (for text-layer.js)
//   { id, method: "pdf" }                                    ->  { pdf }
//
// { ready: true } comes once, when the module is there. A reply is { id, result } or { id, error, crashed }. After a crash the module cannot be used again.
let viewer;
let codeBlocks = null; // of the loaded document, once the text of a page was asked for

async function start() {
  const mod = await import("./umbruch/umbruch_wasm.js");
  await mod.default();
  if (!mod.CpuViewer?.prototype.text) throw new Error("public/umbruch is not a current build (make one with scripts/build-viewer.sh)");
  const created = new mod.CpuViewer();
  self.postMessage({ ready: true });
  return created;
}

const methods = {
  start: () => ({}), // the module is loaded before any request is answered
  load({ html }) {
    const started = performance.now();
    codeBlocks = null;
    const pages = viewer.load(html);
    const sizes = Array.from({ length: pages }, (_, i) => [...viewer.page_size(i)]);
    // where the blocks of the Markdown were put, for the scroll sync
    const blocks = viewer.query("[data-src-line]", ["data-src-line", "data-src-end"], false);
    return { result: { pages, sizes, blocks, links: viewer.links(), log: viewer.log, ms: performance.now() - started } };
  },
  async paint({ index, scale, x, y, width, height }) {
    const started = performance.now();
    const pixels = viewer.render_region(index, scale, x, y, width, height);
    const image = new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length), width, height);
    const bitmap = await createImageBitmap(image);
    return { result: { bitmap, ms: performance.now() - started }, transfer: [bitmap] };
  },
  text({ index }) {
    codeBlocks ??= viewer.query("pre, .codeblock", ["class"], false).flatMap(({ attributes, fragments }, id) => {
      const oneText = !/(^|\s)codeblock(\s|$)/.test(attributes.class ?? ""); // a .codeblock has an element for each line
      return fragments.map((place) => ({ ...place, id, oneText }));
    });
    return { result: { runs: viewer.text(index), code: codeBlocks.filter(({ page }) => page === index) } };
  },
  pdf() {
    const pdf = viewer.pdf();
    return { result: { pdf }, transfer: [pdf.buffer] };
  },
};

let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      viewer ??= await start();
      const { result, transfer } = await methods[data.method](data);
      self.postMessage({ id: data.id, result }, transfer ?? []);
    } catch (err) {
      const crashed = !viewer || err instanceof WebAssembly.RuntimeError;
      self.postMessage({ id: data.id, error: String(err?.message ?? err), crashed });
    }
  });
};
