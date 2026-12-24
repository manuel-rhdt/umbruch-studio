// `?gpu`: the interface of viewer.js with umbruch's GpuViewer, which paints with Vello GPU through WebGL2. Off by
// default; the module has it if built with scripts/build-viewer.sh ... --features gpu. It needs a canvas, so it
// runs on the main thread and a layout blocks the page.
(function (root) {
  "use strict";

  function create() {
    let gpu = null; // { viewer, canvas }
    let html = null; // the document that is loaded, to load it again after the WebGL context was lost

    async function start() {
      const mod = await import("./umbruch/umbruch_wasm.js");
      await mod.default();
      if (!mod.GpuViewer) throw new Error("this build has no GpuViewer (scripts/build-viewer.sh ... --features gpu)");
      const canvas = document.createElement("canvas");
      const viewer = new mod.GpuViewer(canvas);
      while (!viewer.ready()) await new Promise((resolve) => setTimeout(resolve, 10)); // the shaders compile
      return { viewer, canvas };
    }

    // A browser takes the context away from a page in the background (a phone does it readily), for good.
    const lost = () => gpu.canvas.getContext("webgl2")?.isContextLost() ?? false;

    async function current() {
      if (gpu && !lost()) return gpu;
      gpu = await start();
      if (html !== null) gpu.viewer.load(html);
      return gpu;
    }

    return {
      start() {}, // it starts with the first document
      get loaded() {
        return html !== null;
      },
      async load(next) {
        const { viewer } = await current();
        await new Promise((resolve) => setTimeout(resolve)); // let the page paint before the layout blocks it
        const started = performance.now();
        const pages = viewer.load(next);
        html = next;
        const sizes = Array.from({ length: pages }, (_, i) => [...viewer.page_size(i)]);
        const blocks = viewer.query("[data-src-line]", ["data-src-line", "data-src-end"], false);
        // (umbruch's GpuViewer does not tell where the links are)
        return { pages, sizes, blocks, links: [], log: viewer.log, ms: performance.now() - started };
      },
      async paint({ index, scale, x, y, width, height }) {
        const { viewer, canvas } = await current();
        const started = performance.now();
        viewer.render_region(index, scale, x, y, width, height);
        const bitmap = await createImageBitmap(canvas); // called before the browser clears the canvas
        return { bitmap, ms: performance.now() - started };
      },
      text: async () => ({ runs: [], code: [] }), // nor where the text is
      async pdf() {
        const { viewer } = await current();
        return { pdf: viewer.pdf() };
      },
    };
  }

  root.HeliumGpuViewer = { create };
})(self);
