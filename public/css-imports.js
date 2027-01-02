// The `@import` rules of a style sheet. A document chooses its style with one, in the first line of its custom CSS:
//
//   @import "book.css";
//
// The name is that of a file, relative to the style sheet that has the rule, as everywhere in CSS: a style of the
// document's own is `@import "assets/thesis.css";`. A name that no file of the document has can be one of the styles
// that come with the Studio. umbruch does not read @import yet, so `resolve` puts the files in the place of the rules.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./css-variables.js"));
  else root.HeliumImports = factory(root.HeliumCssVariables);
})(typeof self !== "undefined" ? self : this, function (cssVariables) {
  "use strict";

  const rules = cssVariables.importRules;
  const DEFAULT = "default.css"; // without an @import
  const ROOT = "custom.css"; // whose folder is that of the document
  const isWeb = (path) => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path);

  // the path that `reference` means in the file `from`, without `./` and `..`; undefined if it leaves the project
  function join(from, reference) {
    const parts = from.split("/").slice(0, -1);
    let name = reference;
    try {
      name = decodeURIComponent(reference);
    } catch {
      // as it is written
    }
    for (const part of name.split("/")) {
      if (part === "..") {
        if (!parts.length) return undefined;
        parts.pop();
      } else if (part && part !== ".") parts.push(part);
    }
    return parts.join("/");
  }

  const styleRule = (css) => rules(css).rules.find(({ path }) => !isWeb(path));
  const importsStyle = (css) => Boolean(styleRule(css));
  // The style that the custom CSS chooses, as it is written there
  const chosen = (css) => styleRule(css)?.path ?? DEFAULT;

  // The custom CSS with another style: in the place of the one it has, or in a new first line
  function choose(css, path) {
    const rule = `@import "${path}";`;
    const old = styleRule(css);
    if (old) return css.slice(0, old.start) + rule + css.slice(old.end);
    return `${rule}\n${css.trim() ? `\n${css.trimStart()}` : ""}`;
  }

  // the addresses in a file that is put into the custom CSS, from there
  const CSS_URL = /(\/\*[^]*?\*\/)|(\burl\(\s*)(["']?)([^"')\s]+)\3(\s*\))/g;
  const rebase = (css, from) =>
    from === ROOT ? css : css.replace(CSS_URL, (whole, comment, open, quote, address, close) => {
      if (comment || isWeb(address) || address.startsWith("#")) return whole;
      const path = join(from, address);
      return path === undefined ? whole : `${open}${quote}${path.split("/").map(encodeURIComponent).join("/")}${quote}${close}`;
    });

  // The custom CSS with the line that names its style
  const complete = (css) => (importsStyle(css) ? css : choose(css, DEFAULT));

  // The custom CSS with its files: { style, own, files, errors }.
  //   style   the text of the imported files
  //   own     the rest of the custom CSS
  //   files   the imported files, [{ path, css, builtIn }]; `path` is where the document looks for it
  // `read(path)` returns the text of a file of the document, or undefined. `builtIn` are the styles of the Studio,
  // a Map from file name to text.
  function resolve(customCss, { read = () => undefined, builtIn = new Map() } = {}) {
    const files = new Map();
    const errors = [];
    const load = (path) => {
      const own = read(path);
      const name = path.split("/").pop();
      const css = own ?? builtIn.get(name);
      if (css !== undefined && !files.has(path)) files.set(path, { path, css, builtIn: own === undefined });
      return css;
    };
    const expand = (css, file, inside) => {
      const { rules: found } = rules(css);
      let out = "";
      let at = 0;
      for (const rule of found) {
        out += rebase(css.slice(at, rule.start), file);
        at = rule.end;
        if (isWeb(rule.path)) {
          out += css.slice(rule.start, rule.end); // (umbruch reports it)
          continue;
        }
        const path = join(file, rule.path);
        const problem = (text) => errors.push(`${file}: @import "${rule.path}": ${text}`);
        if (path !== undefined && inside.includes(path)) problem("the file imports itself");
        else if (/^(?:layer|supports)\b/i.test(rule.conditions)) problem("layer and supports() are not possible");
        else {
          const text = path === undefined ? undefined : load(path);
          if (text === undefined) problem(`there is no such file${/^[\w-]+\.css$/.test(rule.path) ? ", nor a style with this name" : ""}`);
          else {
            const inner = `${expand(text, path, [...inside, path]).trim()}\n`;
            out += rule.conditions ? `@media ${rule.conditions} {\n${inner}}\n` : inner;
          }
        }
      }
      return out + rebase(css.slice(at), file);
    };
    customCss = complete(customCss);
    const last = rules(customCss).rules.filter(({ path }) => !isWeb(path)).at(-1).end;
    const style = expand(customCss.slice(0, last), ROOT, [ROOT]);
    return { style, own: customCss.slice(last), files: [...files.values()], errors };
  }

  return { DEFAULT, importsStyle, chosen, choose, complete, resolve };
});
