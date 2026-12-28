// Google Fonts for the style settings: a curated list of text families whose static TrueType files
// are in https://github.com/google/fonts (all under the SIL Open Font License, which allows embedding),
// loaded on demand through jsDelivr.
//
// umbruch cannot read WOFF/WOFF2 (and ignores variation axes), which is what the Google Fonts CSS API
// and variable fonts give; the static .ttf files of the repository are what it can embed. A family
// is only in the list if all its files were checked to exist, so adding one means looking at
// https://github.com/google/fonts/tree/main/ofl/<family> for files named <Prefix>-Regular.ttf, ...
//
// `embed(html)` adds an @font-face rule (with a `data:` URI, the only kind umbruch loads in the browser)
// for every family that the style sheet of a generated document names, and returns the document and
// the warnings for the families that could not be loaded; such a family falls back to the generic
// family that ends its font stack.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumFonts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // The commit of google/fonts (of November 2026), so that a document looks the same tomorrow: on a branch files change
  // or are renamed.
  const REF = "5026800714d07231937d92eb4cceabf06e05d74e";
  const BASE = `https://cdn.jsdelivr.net/gh/google/fonts@${REF}/`;
  const CACHE_NAME = "helium-google-fonts-v1";

  // [family, generic family, directory in google/fonts, file prefix, faces]; the faces are r(egular),
  // b(old), i(talic) and z (bold italic), files named <prefix>-Regular.ttf, -Bold, -Italic, -BoldItalic
  const FAMILIES = [
    ["Lato", "sans-serif", "ofl/lato", "Lato", "rbiz"],
    ["Carlito", "sans-serif", "ofl/carlito", "Carlito", "rbiz"],
    ["Fira Sans", "sans-serif", "ofl/firasans", "FiraSans", "rbiz"],
    ["Alegreya Sans", "sans-serif", "ofl/alegreyasans", "AlegreyaSans", "rbiz"],
    ["PT Sans", "sans-serif", "ofl/ptsans", "PT_Sans-Web", "rbiz"],
    ["Oxygen", "sans-serif", "ofl/oxygen", "Oxygen", "rb"],
    ["Andika", "sans-serif", "ofl/andika", "Andika", "rbiz"],
    ["Crimson Text", "serif", "ofl/crimsontext", "CrimsonText", "rbiz"],
    ["Cardo", "serif", "ofl/cardo", "Cardo", "rbi"],
    ["Gentium Book Plus", "serif", "ofl/gentiumbookplus", "GentiumBookPlus", "rbiz"],
    ["Gentium Plus", "serif", "ofl/gentiumplus", "GentiumPlus", "rbiz"],
    ["PT Serif", "serif", "ofl/ptserif", "PT_Serif-Web", "rbiz"],
    ["Spectral", "serif", "ofl/spectral", "Spectral", "rbiz"],
    ["Arvo", "serif", "ofl/arvo", "Arvo", "rbiz"],
    ["Tinos", "serif", "ofl/tinos", "Tinos", "rbiz"],
    ["Caladea", "serif", "ofl/caladea", "Caladea", "rbiz"],
    ["IBM Plex Serif", "serif", "ofl/ibmplexserif", "IBMPlexSerif", "rbiz"],
    ["Charis SIL", "serif", "ofl/charissil", "CharisSIL", "rbiz"],
    ["Noticia Text", "serif", "ofl/noticiatext", "NoticiaText", "rbiz"],
    ["Neuton", "serif", "ofl/neuton", "Neuton", "rbi"],
    ["IBM Plex Mono", "monospace", "ofl/ibmplexmono", "IBMPlexMono", "rbiz"],
    ["Fira Mono", "monospace", "ofl/firamono", "FiraMono", "rb"],
    ["Cousine", "monospace", "ofl/cousine", "Cousine", "rbiz"],
    ["Courier Prime", "monospace", "ofl/courierprime", "CourierPrime", "rbiz"],
    ["Anonymous Pro", "monospace", "ofl/anonymouspro", "AnonymousPro", "rbiz"],
  ].map(([family, generic, dir, prefix, faces]) => ({ family, generic, dir, prefix, faces }));

  const FACES = {
    r: { name: "Regular", weight: 400, style: "normal" },
    b: { name: "Bold", weight: 700, style: "normal" },
    i: { name: "Italic", weight: 400, style: "italic" },
    z: { name: "BoldItalic", weight: 700, style: "italic" },
  };

  const byName = new Map(FAMILIES.map((entry) => [entry.family, entry]));

  // The value of a font setting for the family: a font stack that ends with the generic family.
  const stack = (entry) => `"${entry.family}", ${entry.generic}`;

  // [{ value, label, group }] for the font selects of the style settings
  function options() {
    return FAMILIES.map((entry) => ({ value: stack(entry), label: entry.family, group: "Google Fonts" }));
  }

  const url = (entry, key) => `${BASE}${entry.dir}/${entry.prefix}-${FACES[key].name}.ttf`;

  // The families of the list that the CSS names in quotes. Consume comments and whole quoted
  // strings (including empty strings) so their quotes cannot be mistaken for the start of a name.
  function familiesIn(css) {
    const found = [];
    for (const m of css.matchAll(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g)) {
      const token = m[0];
      if (token.startsWith("/*")) continue;
      const entry = byName.get(token.slice(1, -1));
      if (entry && !found.includes(entry)) found.push(entry);
    }
    return found;
  }

  function base64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  // Downloads of this page view, shared by the compiles: url -> Promise<base64>
  const loaded = new Map();

  async function download(address, fetchFn, cache) {
    let response = cache && (await cache.match(address).catch(() => undefined));
    if (!response) {
      response = await fetchFn(address);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (cache) await cache.put(address, response.clone()).catch(() => {});
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    // a TrueType (0x00010000) or "true" or OpenType ("OTTO") file; anything else is an error page
    const magic = String.fromCharCode(...bytes.subarray(0, 4));
    if (!(magic === "\0\x01\0\0" || magic === "true" || magic === "OTTO")) throw new Error("not a font file");
    return base64(bytes);
  }

  function face(address, fetchFn, cache) {
    if (!loaded.has(address)) {
      const promise = download(address, fetchFn, cache);
      promise.catch(() => loaded.delete(address)); // try again at the next compile
      loaded.set(address, promise);
    }
    return loaded.get(address);
  }

  async function openCache() {
    try {
      return typeof caches === "object" ? await caches.open(CACHE_NAME) : undefined;
    } catch {
      return undefined; // private mode, insecure context, ...
    }
  }

  // The @font-face rules for one family; the regular face must load, the others are optional
  // (a document without bold text works without the bold face).
  async function fontFaceRules(entry, source) {
    const keys = [...entry.faces];
    const results = await Promise.allSettled(keys.map((key) => source(url(entry, key))));
    if (results[0].status === "rejected") throw new Error(`${entry.family}: ${results[0].reason.message}`);
    const warnings = [];
    const rules = [];
    results.forEach((result, n) => {
      const spec = FACES[keys[n]];
      if (result.status === "rejected") {
        warnings.push(`${entry.family} ${spec.name}: ${result.reason.message}`);
        return;
      }
      rules.push(
        `@font-face { font-family: "${entry.family}"; font-weight: ${spec.weight}; font-style: ${spec.style}; ` +
          `src: url(${result.value}) format("truetype"); }`,
      );
    });
    return { rules, warnings };
  }

  async function stylesheetFonts(css, { fetch: fetchFn = globalThis.fetch, link = false } = {}) {
    const wanted = familiesIn(css);
    if (!wanted.length) return { rules: [], warnings: [] };
    const cache = link ? undefined : await openCache();
    const source = async (address) => (link ? address : `data:font/ttf;base64,${await face(address, fetchFn, cache)}`);
    const warnings = [];
    const rules = [];
    await Promise.all(
      wanted.map(async (entry) => {
        try {
          const result = await fontFaceRules(entry, source);
          rules.push(...result.rules);
          warnings.push(...result.warnings);
        } catch (err) {
          warnings.push(`${err.message}; ${stack(entry).split(", ")[1]} is used instead`);
        }
      }),
    );
    return { rules, warnings: warnings.map((w) => `[WARN google-fonts] ${w}`) };
  }

  async function embedStylesheet(css, options) {
    const { rules, warnings } = await stylesheetFonts(css, options);
    return { css: rules.length ? `${rules.join("\n")}\n${css}` : css, warnings };
  }

  // Adds the fonts that the document's style sheets name. Returns { html, warnings }. With `options.link` the rules
  // have the addresses of the files, and nothing is downloaded.
  async function embed(html, options) {
    const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
    const { rules, warnings } = await stylesheetFonts(css, options);
    // Put the faces in the generated head.
    const withFonts = rules.length ? html.replace("<style>", () => `<style>\n${rules.join("\n")}\n`) : html;
    return { html: withFonts, warnings };
  }

  return { FAMILIES, options, stack, url, familiesIn, embed, embedStylesheet };
});
