// Puts the images, fonts and style sheets that an HTML document names into it, since umbruch does not load anything
// from the web: `embed(html, { files, load })` resolves to { html, problems, failed }.
//
//   files     what was sent with the document, a Map from path to bytes
//   load      `load(url, kind)` for what is on the web, see fetcher.js
//   problems  one message for each reference that could not be loaded; `failed` has these references. They stay in
//             the document as they were.
//
// Only the places that change are written, so the rest of the document is what was sent.
import { parse } from "parse5";
import { sniff } from "./fetcher.js";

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

export async function embed(html, { files = new Map(), load }) {
  const problems = new Set();
  const failed = new Set();
  const uris = new Map(); // of the files, by their address
  let embedded = 0;

  // What a reference in a text at `base` (undefined for the document) refers to: { file } or { url }, or undefined
  // for what is left to umbruch (a data: URI, a place in the document, a file that was not sent)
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
  }

  async function get(reference, base, kind) {
    try {
      const target = resolve(reference, base);
      if (!target) return;
      if (target.url) return await load(target.url, kind);
      const bytes = files.get(target.file);
      return { bytes, type: kind === "style" ? "text/css" : sniff(bytes) ?? "application/octet-stream" };
    } catch (error) {
      failed.add(reference.trim());
      problems.add(`${reference.trim().slice(0, 300)}: ${error instanceof TypeError ? "the address could not be loaded" : error.message}`);
    }
  }

  async function dataUri(reference, base, kind) {
    const found = await get(reference, base, kind);
    if (!found) return;
    const uri = uris.get(found.bytes) ?? `data:${found.type};base64,${toBase64(found.bytes)}`;
    uris.set(found.bytes, uri);
    embedded += uri.length;
    if (embedded <= MAX_EMBEDDED) return uri;
    failed.add(reference.trim());
    problems.add(`${reference.trim().slice(0, 300)}: the document is too large with its images and fonts`);
  }

  // CSS with its url()s. Of the sources of a font only the first is taken that umbruch can read.
  async function embedCss(css, base) {
    const changes = [];
    let at = ""; // the at-rule that has not begun its block
    let inFont = false;
    let hasSource = false;
    for (const match of css.matchAll(CSS)) {
      const [token, ...quoted] = match;
      if (token[0] === "@") at = token.toLowerCase();
      else if (token === ";") at = "";
      else if (token === "{") [inFont, at, hasSource] = [at === "@font-face", "", false];
      else if (token === "}") [inFont, at] = [false, ""];
      else if (/^src/i.test(token)) hasSource = false;
      if (!/^url\(/i.test(token) || at) continue; // `@import url()`, which umbruch does not have
      const reference = unescapeCss(quoted.find((text) => text !== undefined) ?? "");
      if (inFont && (hasSource || /\.(?:eot|svgz?)(?:[?#]|$)/i.test(reference))) continue;
      hasSource = true;
      changes.push(dataUri(reference, base, inFont ? "font" : "image").then((uri) => uri && { from: match.index, to: match.index + token.length, text: `url(${uri})` }));
    }
    return changed(css, (await Promise.all(changes)).filter(Boolean));
  }

  const elements = [];
  const stack = [parse(html, { sourceCodeLocationInfo: true })];
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName) elements.push(node);
    if (node.childNodes) stack.push(...node.childNodes.toReversed());
  }
  const attribute = (node, name) => node.attrs.find((attr) => attr.name === name && (!attr.prefix || attr.prefix === "xlink"));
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
  return { html: changed(html, (await Promise.all(changes)).filter(Boolean)), problems: [...problems], failed: [...failed] };
}
