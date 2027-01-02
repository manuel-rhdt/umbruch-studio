// The fonts that the styles offer besides the built-in ones of umbruch: most are from https://github.com/google/fonts, and
// Computer Modern is from the npm package computer-modern. All have the SIL Open Font License, which allows embedding.
// They are loaded on demand through jsDelivr.
//
// Adding a family means looking up its files, as all in the list were: in google/fonts they are in ofl/<family>/, and a
// name with [wght] is that of a variable font, whose range of weights has to be in the list. A math font needs the
// OpenType table MATH and letters such as ℋ and 𝔄 (the Libertinus Math of google/fonts has no such table, and Fira Math
// no such letters).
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

  // The commit of google/fonts (of November 2026) and the version of the package, so that a document looks the same
  // tomorrow: on a branch files change or are renamed.
  const GOOGLE = "https://cdn.jsdelivr.net/gh/google/fonts@5026800714d07231937d92eb4cceabf06e05d74e/ofl/";
  const COMPUTER_MODERN = "https://cdn.jsdelivr.net/npm/computer-modern@0.1.3/fonts/";
  const CACHE_NAME = "helium-google-fonts-v1";

  const FACES = {
    r: { name: "Regular", weight: "400", style: "normal" },
    b: { name: "Bold", weight: "700", style: "normal" },
    i: { name: "Italic", weight: "400", style: "italic" },
    z: { name: "BoldItalic", weight: "700", style: "italic" },
  };

  // Files named <prefix>-Regular.ttf, -Bold, -Italic and -BoldItalic; `keys` are those that there are
  const fixed = (family, generic, prefix, keys) => ({
    family, generic, group: "Google Fonts",
    faces: [...keys].map((key) => ({ ...FACES[key], url: `${GOOGLE}${prefix}-${FACES[key].name}.ttf` })),
  });
  // Variable fonts: <prefix>[<axes>].ttf and <prefix>-Italic[<axes>].ttf
  const variable = (family, generic, prefix, axes, weight) => ({
    family, generic, group: "Google Fonts",
    faces: [["Regular", "normal", ""], ["Italic", "italic", "-Italic"]].map(([name, style, suffix]) =>
      ({ name, weight, style, url: `${GOOGLE}${prefix}${suffix}%5B${axes}%5D.ttf` })),
  });
  const computerModern = (family, generic, prefix) => ({
    family, generic, group: "Computer Modern (LaTeX)",
    faces: [["r", "500-roman"], ["b", "700-roman"], ["i", "500-italic"], ["z", "700-italic"]].map(([key, suffix]) =>
      ({ ...FACES[key], url: `${COMPUTER_MODERN}${prefix}-${suffix}.ttf` })),
  });

  // The first face of a family is the regular one.
  const FAMILIES = [
    computerModern("CMU Serif", "serif", "cmu-serif"),
    computerModern("CMU Sans Serif", "sans-serif", "cmu-sans-serif"),
    computerModern("CMU Typewriter Text", "monospace", "cmu-typewriter-text"),
    fixed("Arvo", "serif", "arvo/Arvo", "rbiz"),
    fixed("Caladea", "serif", "caladea/Caladea", "rbiz"),
    fixed("Cardo", "serif", "cardo/Cardo", "rbi"),
    fixed("Charis SIL", "serif", "charissil/CharisSIL", "rbiz"),
    fixed("Crimson Text", "serif", "crimsontext/CrimsonText", "rbiz"),
    variable("EB Garamond", "serif", "ebgaramond/EBGaramond", "wght", "400 800"),
    fixed("Gentium Book Plus", "serif", "gentiumbookplus/GentiumBookPlus", "rbiz"),
    fixed("Gentium Plus", "serif", "gentiumplus/GentiumPlus", "rbiz"),
    fixed("IBM Plex Serif", "serif", "ibmplexserif/IBMPlexSerif", "rbiz"),
    fixed("Libertinus Serif", "serif", "libertinusserif/LibertinusSerif", "rbiz"),
    fixed("Neuton", "serif", "neuton/Neuton", "rbi"),
    fixed("Noticia Text", "serif", "noticiatext/NoticiaText", "rbiz"),
    fixed("PT Serif", "serif", "ptserif/PT_Serif-Web", "rbiz"),
    variable("Source Serif 4", "serif", "sourceserif4/SourceSerif4", "opsz,wght", "200 900"),
    fixed("Spectral", "serif", "spectral/Spectral", "rbiz"),
    variable("STIX Two Text", "serif", "stixtwotext/STIXTwoText", "wght", "400 700"),
    fixed("Tinos", "serif", "tinos/Tinos", "rbiz"),
    fixed("Alegreya Sans", "sans-serif", "alegreyasans/AlegreyaSans", "rbiz"),
    fixed("Andika", "sans-serif", "andika/Andika", "rbiz"),
    fixed("Carlito", "sans-serif", "carlito/Carlito", "rbiz"),
    fixed("Fira Sans", "sans-serif", "firasans/FiraSans", "rbiz"),
    variable("Inter", "sans-serif", "inter/Inter", "opsz,wght", "100 900"),
    fixed("Lato", "sans-serif", "lato/Lato", "rbiz"),
    variable("Open Sans", "sans-serif", "opensans/OpenSans", "wdth,wght", "300 800"),
    fixed("Oxygen", "sans-serif", "oxygen/Oxygen", "rb"),
    fixed("PT Sans", "sans-serif", "ptsans/PT_Sans-Web", "rbiz"),
    variable("Roboto", "sans-serif", "roboto/Roboto", "wdth,wght", "100 900"),
    variable("Source Sans 3", "sans-serif", "sourcesans3/SourceSans3", "wght", "200 900"),
    fixed("Anonymous Pro", "monospace", "anonymouspro/AnonymousPro", "rbiz"),
    fixed("Courier Prime", "monospace", "courierprime/CourierPrime", "rbiz"),
    fixed("Cousine", "monospace", "cousine/Cousine", "rbiz"),
    fixed("Fira Mono", "monospace", "firamono/FiraMono", "rb"),
    fixed("IBM Plex Mono", "monospace", "ibmplexmono/IBMPlexMono", "rbiz"),
    variable("JetBrains Mono", "monospace", "jetbrainsmono/JetBrainsMono", "wght", "100 800"),
    variable("Source Code Pro", "monospace", "sourcecodepro/SourceCodePro", "wght", "200 900"),
    fixed("Noto Sans Math", "math", "notosansmath/NotoSansMath", "r"),
  ];

  const byName = new Map(FAMILIES.map((entry) => [entry.family, entry]));

  // The value of a font setting for the family: a font stack that ends with the generic family.
  const stack = (entry) => `"${entry.family}", ${entry.generic}`;

  // [{ value, label, group }] for the font selects of the style settings: with `generic` ("monospace", "math") only the
  // families of that kind, and else those for text
  function options(generic) {
    return FAMILIES.filter((entry) => (generic ? entry.generic === generic : entry.generic !== "math"))
      .map((entry) => ({ value: stack(entry), label: entry.family, group: entry.group }));
  }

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
    const results = await Promise.allSettled(entry.faces.map((face) => source(face.url)));
    if (results[0].status === "rejected") throw new Error(`${entry.family}: ${results[0].reason.message}`);
    const warnings = [];
    const rules = [];
    results.forEach((result, n) => {
      const { name, weight, style } = entry.faces[n];
      if (result.status === "rejected") {
        warnings.push(`${entry.family} ${name}: ${result.reason.message}`);
        return;
      }
      rules.push(
        `@font-face { font-family: "${entry.family}"; font-weight: ${weight}; font-style: ${style}; ` +
          `src: url(${result.value}) format("truetype"); }`,
      );
    });
    return { rules, warnings };
  }

  async function stylesheetFonts(css, { fetch: fetchFn = globalThis.fetch, link = false } = {}) {
    // (a font that the document brings itself is the one that it means)
    const own = new Set([...css.matchAll(/@font-face\s*\{[^}]*?font-family:\s*["']?([^"';}]+)/g)].map((m) => m[1].trim()));
    const wanted = familiesIn(css).filter(({ family }) => !own.has(family));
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
    return { rules, warnings: warnings.map((w) => `[WARN web-fonts] ${w}`) };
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

  return { FAMILIES, options, stack, familiesIn, embed, embedStylesheet };
});
