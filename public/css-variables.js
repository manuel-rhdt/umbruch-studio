// The custom properties in the `:root` rules of a style sheet, `:root { --size: 12pt; }`, read and changed in its text.
// The options of a style are kept there, in the custom CSS of the document: the sidebar changes these lines and
// nothing else. Rules inside of another one (`@media`) and comments are left alone.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumCssVariables = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // The index after the comment, string or bracket that starts at `i`, or `i` if none does
  function skip(css, i) {
    if (css.startsWith("/*", i)) {
      const end = css.indexOf("*/", i + 2);
      return end < 0 ? css.length : end + 2;
    }
    if (css[i] === "\\") return Math.min(i + 2, css.length);
    if (css[i] === '"' || css[i] === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== css[i] && css[j] !== "\n") j += css[j] === "\\" ? 2 : 1;
      return Math.min(j + 1, css.length);
    }
    if (css[i] === "(") {
      let j = i + 1;
      // (an address without quotes can have anything in it, such as the `;` and `//` of a data: URL)
      const address = /url$/i.test(css.slice(Math.max(0, i - 3), i)) && !/^\s*["']/.test(css.slice(j, j + 20));
      while (j < css.length && css[j] !== ")") {
        if (!address && /[;{}]/.test(css[j])) return j; // not closed
        j = address ? j + 1 : Math.max(skip(css, j), j + 1);
      }
      return Math.min(j + 1, css.length);
    }
    return i;
  }

  const plain = (text) => text.replace(/\/\*[^]*?(?:\*\/|$)/g, " ").trim();

  // The rules at the top, before which only comments, @charset and each other can be:
  // { rules: [{ start, end, path, conditions }], end }, `end` being where the last one ends
  function importRules(css) {
    const found = [];
    let i = 0;
    let end = 0;
    for (;;) {
      while (i < css.length && (/\s/.test(css[i]) || css.startsWith("/*", i))) i = css[i] === "/" ? skip(css, i) : i + 1;
      const at = /^@(import|charset)(?=[\s"'(]|$)/i.exec(css.slice(i, i + 20));
      if (!at) return { rules: found, end };
      const start = i;
      i += at[0].length;
      while (i < css.length && css[i] !== ";" && css[i] !== "}" && css[i] !== "{") i = Math.max(skip(css, i), i + 1);
      const text = css.slice(start + at[0].length, i);
      end = i = css[i] === ";" ? i + 1 : i;
      const [, , quoted, , inUrl, conditions] = /^\s*(?:(["'])(.*?)\1|url\(\s*(["']?)(.*?)\3\s*\))([^]*)$/i.exec(text) ?? [];
      const path = quoted ?? inUrl;
      if (/import/i.test(at[1]) && path) found.push({ start, end, path, conditions: conditions.replace(/\/\*[^]*?\*\//g, " ").trim() });
      else if (/import/i.test(at[1])) return { rules: found, end: found.at(-1)?.end ?? 0 }; // not finished
    }
  }

  // The `:root` rules: [{ start, open, close, end, declarations: [{ name, value, start, valueStart, valueEnd, end }] }].
  // `open` is after the `{` and `close` is at the `}`. A rule that is not closed yet goes to the end.
  function rootRules(css) {
    const rules = [];
    let i = 0;
    let start = 0;
    while (i < css.length) {
      const next = skip(css, i);
      if (next !== i) i = next;
      else if (css[i] === ";" || css[i] === "}") start = ++i;
      else if (css[i] === "{") {
        const isRoot = plain(css.slice(start, i)) === ":root";
        const open = ++i;
        const declarations = [];
        let depth = 1;
        let from = i;
        const add = (to, closed) => {
          const text = css.slice(from, to);
          const [, before, name] = /^((?:\s|\/\*[^]*?\*\/)*)(--[\w-]+)\s*:/.exec(text) ?? [];
          if (!name) return;
          const at = from + before.length;
          const colon = css.indexOf(":", at);
          const raw = css.slice(colon + 1, to);
          const valueStart = colon + 1 + raw.length - raw.trimStart().length;
          const valueEnd = Math.max(valueStart, colon + 1 + raw.trimEnd().length);
          declarations.push({ name: name.slice(2), value: plain(raw), start: at, valueStart, valueEnd, end: closed ? to + 1 : to });
        };
        while (i < css.length && depth) {
          const after = skip(css, i);
          if (after !== i) i = after;
          else {
            if (css[i] === "{") depth++;
            else if (css[i] === "}") {
              if (--depth === 0) break;
              from = i + 1;
            } else if (css[i] === ";" && depth === 1) {
              add(i, true);
              from = i + 1;
            }
            i++;
          }
        }
        if (depth <= 1) add(i, false);
        if (isRoot) rules.push({ start: start + css.slice(start, open).search(/:root\s*(?:\/\*[^]*?\*\/\s*)*\{$/), open, close: i, end: Math.min(i + 1, css.length), declarations });
        start = ++i;
      } else i++;
    }
    return rules;
  }

  // { name: value } of what the rules set; of a name that is there twice, the last one counts
  function read(css) {
    return Object.fromEntries(rootRules(css).flatMap((rule) => rule.declarations.map(({ name, value }) => [name, value])));
  }

  // The style sheet with `--name: value`, or without it if the value is null. A new line goes to the end of the first
  // `:root` rule, which is made below the @import rules if there is none. A rule that gets empty is taken out.
  function write(css, name, value) {
    const rules = rootRules(css);
    const found = rules.flatMap((rule) => rule.declarations.filter((entry) => entry.name === name).map((entry) => ({ ...entry, rule })));
    if (value !== null) {
      if (found.length) {
        const { valueStart, valueEnd } = found.at(-1);
        return css.slice(0, valueStart) + value + css.slice(valueEnd);
      }
      const line = `--${name}: ${value};`;
      if (!rules.length) {
        const { end } = importRules(css);
        const [before, after] = [css.slice(0, end), css.slice(end).replace(/^\s*\n/, "")];
        return `${before}${before ? "\n\n" : ""}:root {\n  ${line}\n}\n${after.trim() ? `\n${after}` : ""}`;
      }
      const { open, close, declarations } = rules[0];
      const body = css.slice(open, close);
      const last = declarations.at(-1);
      const text = last && css[last.end - 1] !== ";" ? `${css.slice(open, last.valueEnd)};${css.slice(last.valueEnd, close)}` : body;
      return `${css.slice(0, open)}${text.trimEnd()}\n  ${line}\n${css.slice(close)}`;
    }
    for (const { start, end, rule } of found.reverse()) {
      const rest = css.slice(rule.open, start) + css.slice(end, rule.close);
      if (!rest.trim()) {
        css = css.slice(0, rule.start) + css.slice(rule.end).replace(/^\s*\n/, "");
        continue;
      }
      // the whole line, if there is nothing else on it
      const before = /\n[ \t]*$/.exec(css.slice(0, start));
      const alone = before && /^[ \t]*(?:\n|$)/.test(css.slice(end));
      css = css.slice(0, alone ? before.index : start) + css.slice(end);
    }
    return css;
  }

  return { read, write, importRules };
});
