(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumAssets = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const imageTypes = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml" };
  const fontTypes = { otf: "font/otf", ttf: "font/ttf", woff: "font/woff", woff2: "font/woff2" };

  // a style sheet of the document's own, next to custom.css, which is the document's text and not a file
  const isStyleFile = (path) => /^[^/\\\x00-\x1f.][^/\\\x00-\x1f]*\.css$/i.test(path) && !/^custom\.css$/i.test(path);

  // the files that a document can have: those in assets/, and its styles
  function validPath(path) {
    return typeof path === "string" && (isStyleFile(path) || path.startsWith("assets/")) && path.split("/").every((part) =>
      part && part !== "." && part !== ".." && part.toLowerCase() !== ".git" && !/[\\\x00-\x1f]/.test(part));
  }

  function typeOf(path, types) {
    const extension = path.split(".").pop().toLowerCase();
    return Object.hasOwn(types, extension) ? types[extension] : undefined;
  }
  const imageType = (path) => typeOf(path, imageTypes);

  const href = (path) => path.split("/").map((part) =>
    encodeURIComponent(part).replace(/[()!'*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");

  function dataUrl(src, files, types) {
    let path;
    try {
      if (/[?#]/.test(src)) return;
      path = decodeURIComponent(src).replace(/^\.\//, "");
    } catch {
      return;
    }
    if (!validPath(path)) return;
    const mime = typeOf(path, types);
    const file = files.get(path);
    if (mime && file) return `data:${mime};base64,${file.contents}`;
  }
  const imageUrl = (src, files) => dataUrl(src, files, imageTypes);
  // what a style sheet can load
  const styleUrl = (src, files) => dataUrl(src, files, { ...imageTypes, ...fontTypes });

  function decode(contents) {
    return Uint8Array.from(atob(contents), (char) => char.charCodeAt(0));
  }

  function encode(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary);
  }

  async function digest(algorithm, bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest(algorithm, bytes));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function asset(path, bytes) {
    if (!validPath(path)) throw new Error(`Invalid workspace file path: ${path}`);
    const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const blob = new Uint8Array(header.length + bytes.length);
    blob.set(header);
    blob.set(bytes, header.length);
    const [id, sha] = await Promise.all([digest("SHA-256", bytes), digest("SHA-1", blob)]);
    return { path, id, sha, contents: encode(bytes) };
  }

  // the files of an example, { path: text }
  const fromTexts = (texts = {}) =>
    Promise.all(Object.entries(texts).map(([path, text]) => asset(path, new TextEncoder().encode(text))));

  function imageExtension(bytes) {
    const png = [137, 80, 78, 71, 13, 10, 26, 10];
    if (png.every((byte, i) => bytes[i] === byte)) return "png";
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpg";
    const prefix = new TextDecoder().decode(bytes.subarray(0, 4096));
    if (/^\s*(?:(?:<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->)\s*)*<svg(?:\s|>)/.test(prefix)) return "svg";
    throw new Error("The response is not a PNG, JPEG, or SVG image.");
  }

  async function fetchImage(source, fetchFn) {
    const original = new URL(source.startsWith("//") ? "https:" + source : source);
    if (!["http:", "https:"].includes(original.protocol) || original.username || original.password) {
      throw new Error("Use a public HTTP or HTTPS image URL.");
    }
    if (original.hash) throw new Error("This image uses a URL fragment.");

    // A public GitHub raw link can be read directly from its raw host.
    const github = original.origin === "https://github.com" && !original.search &&
      original.pathname.match(/^\/([^/]+\/[^/]+)\/raw\/(.+)$/);
    const url = github ? `https://raw.githubusercontent.com/${github[1]}/${github[2]}` : original.href;
    let response;
    try {
      response = await fetchFn(url, {
        credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(20000),
      });
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("The download timed out.");
      throw new Error("The browser could not download the image. The host may block cross-origin access.");
    }
    if (!response.ok) throw new Error(`The image server returned HTTP ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { pathname: original.pathname, bytes, extension: imageExtension(bytes) };
  }

  function downloadedPath({ pathname, extension }, taken) {
    let file = pathname.split("/").pop();
    try {
      file = decodeURIComponent(file);
    } catch {
      // Keep the escaped filename if the server provided an invalid escape.
    }
    let stem = file.replace(/\.[a-z\d]{1,8}$/i, "")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 100) || "image";
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = `image-${stem}`;
    let path = `assets/${stem}.${extension}`;
    for (let count = 2; taken.has(path.toLowerCase()); count++) path = `assets/${stem}-${count}.${extension}`;
    taken.add(path.toLowerCase());
    return path;
  }

  async function downloadWebImages(sources, existingPaths, { fetch: fetchFn = globalThis.fetch } = {}) {
    const urls = [...new Set(sources)];
    const taken = new Set(existingPaths.map((path) => path.toLowerCase()));
    const files = [];
    const paths = new Map();
    const failures = [];
    for (let start = 0; start < urls.length; start += 4) {
      const batch = urls.slice(start, start + 4);
      const results = await Promise.allSettled(batch.map((url) => fetchImage(url, fetchFn)));
      for (const [i, result] of results.entries()) {
        const url = batch[i];
        if (result.status === "rejected") {
          failures.push({ url, message: result.reason.message });
          continue;
        }
        const file = await asset(downloadedPath(result.value, taken), result.value.bytes);
        files.push(file);
        paths.set(url, href(file.path));
      }
    }
    return { files, paths, failures };
  }

  function create(indexedDB) {
    let opening;
    function database() {
      if (opening) return opening;
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open("helium-studio-assets", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        opening = undefined;
        throw error;
      });
      return opening;
    }

    async function put(files) {
      if (!files.length) return [];
      const db = await database();
      await new Promise((resolve, reject) => {
        const transaction = db.transaction("files", "readwrite");
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        const storage = transaction.objectStore("files");
        for (const { id, sha, contents } of files) storage.put({ sha, contents }, id);
      });
      return files.map(({ path, id }) => ({ path, id }));
    }

    async function get(entries) {
      if (!entries.length) return [];
      const db = await database();
      const storage = db.transaction("files").objectStore("files");
      return Promise.all(entries.map(({ path, id }) => new Promise((resolve, reject) => {
        const request = storage.get(id);
        request.onsuccess = () => request.result
          ? resolve({ path, id, ...request.result })
          : reject(new Error(`Workspace file is missing from this browser: ${path}`));
        request.onerror = () => reject(request.error);
      })));
    }

    return { put, get };
  }

  return { validPath, isStyleFile, imageType, href, imageUrl, styleUrl, decode, asset, fromTexts, create, downloadWebImages };
});
