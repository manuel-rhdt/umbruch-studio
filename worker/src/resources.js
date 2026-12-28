// Puts the images, fonts and style sheets that an HTML document names into it, since umbruch does not load anything
// from the web: `embed(html, { files, load })` resolves to { html, problems, failed, originals }. It also reports what
// umbruch would leave out without a word.
//
//   files     what was sent with the document, a Map from path to bytes
//   load      `load(url, kind)` for what is on the web, see fetcher.js
//   problems  see problems.js; `failed` is a Set of the references that could not be loaded. They stay in the document
//             as they were.
//   originals a Map from each data: URI to the reference that was there
//
// Only the places that change are written, so the rest of the document is what was sent.
import { parse } from "parse5";
import { sniff } from "./fetcher.js";
import { LoadError, problem, unique } from "./problems.js";

const MAX_EMBEDDED = 40 * 1024 * 1024; // characters of all data: URIs, since a document can name a file often

const IMAGE_ATTRIBUTES = { img: "src", input: "src", object: "data", embed: "src", video: "poster", image: "href" };

const CSS = new RegExp([
  /\/\*[^]*?(?:\*\/|$)/, // a comment
  /"(?:\\[^]|[^"\\])*(?:"|$)|'(?:\\[^]|[^'\\])*(?:'|$)/, // a string
  /url\(\s*(?:"((?:\\[^]|[^"\\])*)"|'((?:\\[^]|[^'\\])*)'|((?:\\[^]|[^\\()"'\s])*))\s*\)/,
  /@[\w-]+|[{};]|\bsrc\s*:/,
].map(({ source }) => source).join("|"), "gi");

const unescapeCss = (text) => text.replace(/\\(?:([\da-f]{1,6})\s?|\r?\n|([^]))/gi, (_, hex, char) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char ?? ""));
const escapeAttribute = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const decodeText = (bytes) => new TextDecoder().decode(bytes);

export function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// The changes { from, to, text } made to a text
function changed(text, changes) {
  let out = "";
  let at = 0;
  for (const change of changes.sort((a, b) => a.from - b.from)) {
    out += text.slice(at, change.from) + change.text;
    at = change.to;
  }
  return out + text.slice(at);
}

function elementsOf(html) {
  const elements = [];
  // (without scripts, <noscript> has elements)
  const stack = [parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: false })];
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName) elements.push(node);
    if (node.childNodes) stack.push(...node.childNodes.toReversed());
  }
  return elements;
}
const attribute = (node, name) => node.attrs.find((attr) => attr.name === name && (!attr.prefix || attr.prefix === "xlink"));

const SCRIPT = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i;
const decodeId = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

// What is in the document and not in the PDF, and umbruch does not say so. `svg` is the name of an SVG file.
function silentLosses(elements, svg) {
  const ids = new Set(elements.flatMap((node) => [attribute(node, "id")?.value, node.tagName === "a" && attribute(node, "name")?.value]));
  const found = [];
  const add = (code, message, options) => found.push(problem(code, svg ? `${svg}: ${message}` : message, options));
  for (const node of elements) {
    const value = (name) => attribute(node, name)?.value.trim();
    const inSvg = node.namespaceURI.endsWith("/svg");
    if (node.tagName === "script" && SCRIPT.test((value("type") ?? "").split(";")[0].trim())) {
      add("not_supported", "a <script> is not run: what it would write is missing", { resource: value("src") });
    } else if (inSvg && (node.tagName === "use" || node.tagName === "feImage")) {
      const href = value("href");
      if (!href || (node.tagName === "feImage" && /^data:/i.test(href))) continue;
      if (!href.startsWith("#")) add("not_supported", `<${node.tagName}> can only refer to the same document`, { resource: href });
      else if (!ids.has(decodeId(href.slice(1)))) add("file_missing", `<${node.tagName}> refers to nothing`, { resource: href });
    } else if (node.tagName === "a" && !inSvg) {
      const href = value("href");
      if (href?.startsWith("#") && href !== "#" && !/^#top$/i.test(href) && !ids.has(decodeId(href.slice(1)))) add("dead_link", "a link goes to a place that is not in the document", { severity: "warning", resource: href });
    } else if (node.tagName === "source" && node.parentNode?.tagName === "picture") {
      add("render_warning", "the <source> of a <picture> is ignored, its <img> is shown", { severity: "warning", resource: value("srcset") });
    } else if (node.tagName === "audio" || (node.tagName === "video" && !value("poster"))) {
      add("render_warning", `a PDF does not show <${node.tagName}>`, { severity: "warning", resource: value("src") });
    }
  }
  return found;
}

export async function embed(html, { files = new Map(), load }) {
  const problems = [];
  const failed = new Set();
  const uris = new Map(); // of the files, by their bytes
  const originals = new Map();
  let embedded = 0;

  // What a reference in a text at `base` (undefined for the document) refers to: { file } or { url }, or undefined
  // for what is left to umbruch (a data: URI, a place in the document)
  function resolve(reference, base) {
    const text = reference.trim();
    if (!text || text.startsWith("#") || /^data:/i.test(text)) return;
    if (/^[a-z][a-z\d+.-]*:/i.test(text)) return { url: text };
    if (text.startsWith("//")) return { url: `https:${text}` };
    if (!base || base === documentBase) {
      let path = text.split(/[?#]/)[0];
      try {
        path = decodeURIComponent(path);
      } catch {
        // as it is written
      }
      path = path.replace(/^(?:\.?\/)+/, "");
      if (files.has(path)) return { file: path };
    }
    if (base) return { url: new URL(text, base).href };
    throw new LoadError("file_missing", "it was not sent with the document");
  }

  // `report` is told of the problem
  async function get(reference, base, kind, report = (found) => problems.push(found)) {
    try {
      const target = resolve(reference, base);
      if (!target) return;
      if (target.url) return await load(target.url, kind);
      const bytes = files.get(target.file);
      const type = kind === "style" ? "text/css" : sniff(bytes);
      if (kind !== "style" && !type?.startsWith(`${kind}/`)) throw new LoadError("invalid_resource", `it is not ${kind === "font" ? "a font" : "an image"} that can be used`);
      return { bytes, type };
    } catch (cause) {
      const error = cause instanceof LoadError ? cause : new LoadError("fetch_refused", "the address is not valid");
      const resource = reference.trim();
      failed.add(resource);
      report(problem(error.code, `${resource.slice(0, 300)}: ${error.message}`, { resource, retryable: error.retryable }));
    }
  }

  async function dataUri(reference, base, kind, report = (found) => problems.push(found)) {
    const found = await get(reference, base, kind, report);
    if (!found) return;
    if (found.type === "image/svg+xml" && !uris.has(found.bytes)) problems.push(...silentLosses(elementsOf(decodeText(found.bytes)), reference.trim()));
    const uri = uris.get(found.bytes) ?? `data:${found.type};base64,${toBase64(found.bytes)}`;
    uris.set(found.bytes, uri);
    embedded += uri.length;
    if (embedded <= MAX_EMBEDDED) {
      if (!originals.has(uri)) originals.set(uri, reference.trim());
      return uri;
    }
    failed.add(reference.trim());
    report(problem("limit_exceeded", `${reference.trim().slice(0, 300)}: the document is too large with its images and fonts`, { resource: reference.trim() }));
  }

  // The first source of a font that can be used, as a change; if there is one, the others are no loss.
  async function fontSource(sources, base) {
    const missed = [];
    for (const { reference, from, to } of sources) {
      const uri = await dataUri(reference, base, "font", (found) => missed.push(found));
      if (!uri) continue;
      problems.push(...missed.map((found) => ({ ...found, severity: "warning" })));
      return { from, to, text: `url(${uri})` };
    }
    problems.push(...missed);
  }

  // CSS with its url()s
  async function embedCss(css, base) {
    const changes = [];
    let at = ""; // the at-rule that has not begun its block
    let inFont = false;
    let sources = []; // of the last `src` of a font: it is the one that counts
    for (const match of css.matchAll(CSS)) {
      const [token, ...quoted] = match;
      if (token[0] === "@") at = token.toLowerCase();
      else if (token === ";") at = "";
      else if (token === "{") [inFont, at, sources] = [at === "@font-face", "", []];
      else if (token === "}") {
        if (inFont) changes.push(fontSource(sources, base));
        [inFont, at] = [false, ""];
      } else if (/^src/i.test(token)) sources = [];
      if (!/^url\(/i.test(token) || at) continue; // `@import url()`, which umbruch does not have
      const reference = unescapeCss(quoted.find((text) => text !== undefined) ?? "");
      const place = { from: match.index, to: match.index + token.length };
      if (!inFont) changes.push(dataUri(reference, base, "image").then((uri) => uri && { ...place, text: `url(${uri})` }));
      else if (!/\.(?:eot|svgz?)(?:[?#]|$)/i.test(reference)) sources.push({ reference, ...place });
    }
    return changed(css, (await Promise.all(changes)).filter(Boolean));
  }

  const elements = elementsOf(html);
  problems.push(...silentLosses(elements));
  const baseHref = attribute(elements.find((node) => node.tagName === "base" && attribute(node, "href")) ?? { attrs: [] }, "href")?.value;
  const documentBase = /^https:/i.test(baseHref ?? "") && URL.canParse(baseHref) ? new URL(baseHref).href : undefined;

  const changes = [];
  const changeAttribute = async (node, attr, text) => {
    const place = node.sourceCodeLocation?.attrs?.[attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name];
    const value = place && (await text);
    if (value && value !== attr.value) return { from: place.startOffset, to: place.endOffset, text: `${attr.prefix ? `${attr.prefix}:` : ""}${attr.name}="${escapeAttribute(value)}"` };
  };
  for (const node of elements) {
    const place = node.sourceCodeLocation;
    if (!place) continue;
    const style = attribute(node, "style");
    if (style && /url\(/i.test(style.value)) changes.push(changeAttribute(node, style, embedCss(style.value, documentBase)));
    if (node.tagName === "style") {
      const text = node.childNodes[0];
      if (text?.sourceCodeLocation) {
        const { startOffset: from, endOffset: to } = text.sourceCodeLocation;
        changes.push(embedCss(html.slice(from, to), documentBase).then((css) => ({ from, to, text: css })));
      }
    } else if (node.tagName === "link") {
      const href = attribute(node, "href")?.value;
      const rel = (attribute(node, "rel")?.value ?? "").toLowerCase().split(/\s+/);
      if (!href || !rel.includes("stylesheet") || rel.includes("alternate")) continue;
      changes.push(get(href, documentBase, "style").then(async (found) => {
        if (!found) return;
        const css = await embedCss(decodeText(found.bytes), found.url ?? documentBase);
        const media = attribute(node, "media")?.value;
        const text = `<style${media ? ` media="${escapeAttribute(media)}"` : ""}>${css.replace(/<\/(?=style)/gi, "<\\/")}</style>`;
        return { from: place.startOffset, to: place.endOffset, text };
      }));
    } else if (Object.hasOwn(IMAGE_ATTRIBUTES, node.tagName)) {
      const attr = attribute(node, IMAGE_ATTRIBUTES[node.tagName]);
      if (attr) changes.push(changeAttribute(node, attr, dataUri(attr.value, documentBase, "image")));
    }
  }
  return { html: changed(html, (await Promise.all(changes)).filter(Boolean)), problems: unique(problems), failed, originals };
}
