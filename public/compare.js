// compare.html: renders the template examples through pdf.js and through CpuViewer, which paints the preview.
(() => {
  "use strict";
  const SCALE = 2; // device pixels per CSS pixel
  const $ = (id) => document.getElementById(id);
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  function canvas(width, height) {
    return Object.assign(document.createElement("canvas"), { width, height });
  }
  const pixels = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height);

  async function run() {
    $("results").textContent = "";
    const mod = await import("./umbruch/umbruch_wasm.js");
    await mod.default();
    if (!mod.CpuViewer) throw new Error("this umbruch build has no CpuViewer (scripts/build-viewer.sh)");
    const viewer = new mod.CpuViewer();

    for (const template of window.HELIUM_TEMPLATES) {
      $("status").textContent = template.name;
      const title = document.createElement("h2");
      title.textContent = template.name;
      $("results").append(title);
      const files = new Map((await HeliumAssets.fromTexts(template.files)).map((file) => [file.path, file]));
      const { html } = await HeliumPipeline.build({ source: template.example ?? window.HELIUM_EXAMPLE, name: template.name,
        templateHtml: template.html, template: template.css, styleValues: {}, files });
      const fonts = await HeliumFonts.embed(html);
      const count = viewer.load(fonts.html);
      const pdf = await pdfjsLib.getDocument({ data: viewer.pdf() }).promise;
      if (pdf.numPages !== count) throw new Error(`${template.name}: ${count} pages in the preview, ${pdf.numPages} in the PDF`);
      let shifted = null;
      for (let i = 0; i < count; i++) {
        const [w, h] = viewer.page_size(i);
        const width = Math.round(w * SCALE);
        const height = Math.round(h * SCALE);
        const left = canvas(width, height);
        const page = await pdf.getPage(i + 1);
        const viewport = page.getViewport({ scale: (SCALE * 96) / 72 });
        await page.render({ canvasContext: left.getContext("2d"), viewport }).promise;
        const painted = viewer.render_region(i, SCALE, 0, 0, width, height);
        const middle = canvas(width, height);
        middle.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(painted), width, height), 0, 0);
        const row = document.createElement("div");
        row.className = "page";
        const share = HeliumPixelDiff.compare(pixels(left), pixels(middle));
        row.append(left, middle, `page ${i + 1}: ${(100 * share).toFixed(2)} %`);
        $("results").append(row);
        if (i === 0) {
          const moved = canvas(width, height);
          moved.getContext("2d").drawImage(middle, 0, 1);
          shifted = HeliumPixelDiff.compare(pixels(left), pixels(moved));
        }
      }
      $("results").append(`page 1 moved by one pixel: ${(100 * shifted).toFixed(2)} %`);
      await pdf.destroy();
    }
    $("status").textContent = "done";
  }

  $("run").onclick = () => run().catch((err) => ($("status").textContent = String(err?.message ?? err)));
})();
