// Downloads what a document names, within limits, because anyone can send a document with any address in it.
// `createFetcher(...)` is for one document. It returns `load(url, kind)`, which resolves to { bytes, type, url } or
// throws a LoadError with the reason; `kind` is "image", "font", "style" or "text". Nothing here is specific to
// Cloudflare: `fetch` and the options for it (`init(url)`) are passed in. With `network: false` nothing is asked.
import { LoadError } from "./problems.js";

export const LIMITS = {
  files: 30,
  fileBytes: 5 * 1024 * 1024,
  totalBytes: 15 * 1024 * 1024,
  redirects: 3,
  milliseconds: 8000, // for each try, with its redirects
  pauses: [300, 1200], // before the second and the third try, if the server or the network failed
};

const IPV4 = /^\d+(?:\.\d+){3}$/; // `URL` turns every other notation into this one
const LOCAL = /(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|arpa)$/;

// Why an address is not asked, or undefined. This looks at the name only: a container in a network of its own must
// not rely on it, since a public name can point to a private address.
export function refusal(url, blockedHosts = []) {
  if (url.protocol !== "https:") return "only https: addresses are fetched";
  if (url.username || url.password) return "an address with a password is not fetched";
  if (url.port) return "only the standard port is fetched";
  const host = url.hostname.replace(/\.$/, "");
  if (IPV4.test(host) || host.startsWith("[") || !host.includes(".") || LOCAL.test(host)) return "only public host names are fetched";
  if (blockedHosts.includes(host)) return "this host is not fetched";
}

const startsWith = (bytes, ...codes) => codes.every((code, i) => bytes[i] === code);
const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));

// The type of an image or a font that umbruch reads, from its content
export function sniff(bytes) {
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (startsWith(bytes, 0xff, 0xd8, 0xff)) return "image/jpeg";
  const magic = ascii(bytes, 0, 4);
  if (magic === "GIF8") return "image/gif";
  if (magic === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (magic === "\0\x01\0\0" || magic === "true") return "font/ttf";
  if (magic === "OTTO") return "font/otf";
  if (magic === "ttcf") return "font/collection";
  if (magic === "wOFF") return "font/woff";
  if (magic === "wOF2") return "font/woff2";
  if (/^\uFEFF?\s*(?:(?:<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)\s*)*<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 4096)))) return "image/svg+xml";
}

function typeOf(bytes, kind, header) {
  const declared = (header ?? "").split(";")[0].trim().toLowerCase();
  if (kind === "style") {
    if (declared !== "text/css") throw new LoadError("invalid_resource", "it is not a style sheet");
    return "text/css";
  }
  if (kind === "text") return "text/plain";
  const type = sniff(bytes);
  if (!type?.startsWith(`${kind}/`)) throw new LoadError("invalid_resource", `it is not ${kind === "font" ? "a font" : "an image"} that can be used`);
  return type;
}

// The bytes of a body (a ReadableStream or null); `count(length)` is told of every part and can throw.
export async function readAll(body, count) {
  const parts = [];
  let length = 0;
  if (body) {
    const reader = body.getReader();
    try {
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        length += part.value.length;
        count(part.value.length, length);
        parts.push(part.value);
      }
    } catch (error) {
      reader.cancel().catch(() => {});
      throw error;
    }
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

const megabytes = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

export function createFetcher({ fetch, init = () => ({}), blockedHosts = [], limits = LIMITS, network = true }) {
  const loaded = new Map(); // `${kind} ${url}` -> promise
  let total = 0;

  async function attempt(address, kind) {
    const signal = AbortSignal.timeout(limits.milliseconds);
    let url = new URL(address);
    for (let hop = 0; ; hop++) {
      const reason = refusal(url, blockedHosts);
      if (reason) throw new LoadError("fetch_refused", reason);
      const response = await fetch(url.href, { ...init(url), redirect: "manual", signal });
      const location = response.status >= 300 && response.status < 400 && response.headers.get("location");
      if (location) {
        await response.body?.cancel();
        if (hop === limits.redirects) throw new LoadError("fetch_failed", "too many redirects");
        url = new URL(location, url);
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new LoadError("fetch_failed", `the server answered ${response.status}`, RETRYABLE.has(response.status));
      }
      const bytes = await readAll(response.body, (part, length) => {
        total += part;
        if (length > limits.fileBytes) throw new LoadError("limit_exceeded", `it is larger than ${megabytes(limits.fileBytes)}`);
        if (total > limits.totalBytes) throw new LoadError("limit_exceeded", `the files of the document are larger than ${megabytes(limits.totalBytes)} together`);
      });
      const length = response.headers.get("content-length");
      if (length && !response.headers.get("content-encoding") && Number(length) !== bytes.length) throw new LoadError("fetch_failed", "it arrived incomplete", true);
      return { bytes, type: typeOf(bytes, kind, response.headers.get("content-type")), url: url.href };
    }
  }

  async function download(address, kind) {
    for (let tries = 0; ; tries++) {
      try {
        return await attempt(address, kind);
      } catch (cause) {
        const error = cause instanceof LoadError ? cause
          : cause.name === "TimeoutError" ? new LoadError("fetch_failed", `no answer within ${limits.milliseconds / 1000} s`, true)
          : !URL.canParse(address) ? new LoadError("fetch_refused", "the address is not valid")
          : new LoadError("fetch_failed", "the server could not be reached", true);
        if (!error.retryable || tries === limits.pauses.length) throw error;
        await new Promise((resolve) => setTimeout(resolve, limits.pauses[tries]));
      }
    }
  }

  return function load(url, kind) {
    if (!network) return Promise.reject(new LoadError("network_off", "it is on the web, and the network is off for this request"));
    const key = `${kind} ${url}`;
    if (!loaded.has(key)) {
      const promise = loaded.size < limits.files
        ? download(url, kind)
        : Promise.reject(new LoadError("limit_exceeded", `a document can load ${limits.files} files at most`));
      promise.catch(() => {}); // reported by those who wait for it
      if (loaded.size >= limits.files) return promise;
      loaded.set(key, promise);
    }
    return loaded.get(key);
  };
}
