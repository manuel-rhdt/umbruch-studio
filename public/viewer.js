// The page's side of viewer-worker.js: `load`, `paint`, `text` and `pdf` return promises. A worker that crashed, or
// that takes longer than `timeout` for a request (not counting the download of the module), is thrown away; the next
// `load` starts a new one. `paint`, `text` and `pdf` need the document that was loaded last, so they fail until then.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumViewer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function create({ startWorker, timeout = 60_000 }) {
    let worker = null;
    let ready = false; // the module is downloaded and compiled
    let loaded = false; // the worker has a document
    let nextId = 0;
    const pending = new Map();

    function stop(reason) {
      worker?.terminate();
      worker = null;
      ready = false;
      loaded = false;
      const waiting = [...pending.values()];
      pending.clear();
      for (const { reject, timer } of waiting) {
        clearTimeout(timer);
        reject(new Error(reason));
      }
    }

    const startTimer = () =>
      setTimeout(() => stop(`The renderer took longer than ${timeout / 1000} s and was stopped`), timeout);

    function start() {
      const w = startWorker();
      w.onmessage = ({ data }) => {
        if (w !== worker) return;
        if (data.ready) {
          ready = true;
          for (const request of pending.values()) request.timer = startTimer();
          return;
        }
        const request = pending.get(data.id);
        if (!request) return;
        pending.delete(data.id);
        clearTimeout(request.timer);
        if (data.error === undefined) request.resolve(data.result);
        else request.reject(new Error(data.error));
        if (data.crashed) stop(data.error);
      };
      // the script could not be loaded (or the browser has no module workers)
      w.onerror = (event) => {
        if (w === worker) stop(`Could not load the renderer${event.message ? `: ${event.message}` : ""}`);
      };
      return w;
    }

    function request(method, args) {
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject, timer: ready ? startTimer() : undefined });
        worker.postMessage({ id, method, ...args });
      });
    }

    const withDocument = (method, args) =>
      loaded ? request(method, args) : Promise.reject(new Error("no document is loaded"));

    return {
      get loaded() {
        return loaded;
      },
      // starts the download of the module ahead of the first document
      start() {
        if (worker) return;
        worker = start();
        worker.postMessage({ method: "start" });
      },
      async load(html) {
        worker ??= start();
        const result = await request("load", { html });
        loaded = true;
        return result;
      },
      paint: (region) => withDocument("paint", region),
      text: (index) => withDocument("text", { index }),
      pdf: () => withDocument("pdf", {}),
    };
  }

  return { create };
});
