// User-defined styles ("environments"): a CSS class whose text properties the user sets, for use as
// `::: {.note}` (a block) or `[text]{.note}` (a span) in the Markdown.
//
// The styles are kept in the custom CSS, not in the template, so they stay when the template changes. A style is
// a `use: text-style` block (see style-groups.js) that is marked `custom: true`:
//
//   /* @settings
//   name: "Note"
//   id: style-note
//   custom: true
//   use: text-style
//   selector: ".note"
//   units: { size: em, space-before: em, space-after: em }
//   only: ["size", "color"]
//   */
//
// `only` is the subset of properties that the style overrides, everything else is inherited from the
// element it is in, so from the document defaults. This module reads and rewrites those blocks in the text
// of a style sheet; blocks that are not marked `custom` are left exactly as they are (the sidebar
// does not touch what a template or the user wrote by hand).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("js-yaml"), require("./style-groups.js"));
  else root.HeliumCustomStyles = factory(root.jsyaml, root.HeliumStyleGroups);
})(typeof self !== "undefined" ? self : this, function (yaml, groups) {
  "use strict";

  const KEYS = Object.keys(groups.GROUPS["text-style"]);
  const TITLES = Object.fromEntries(KEYS.map((key) => [key, groups.GROUPS["text-style"][key].setting.title]));
  const BLOCK = /\/\*\s*@settings\b([\s\S]*?)\*\/\n?/g;

  // [{ id, name, cls, keys, start, end }] for the custom styles of the style sheet, in order
  function list(css) {
    const found = [];
    for (const m of String(css).matchAll(BLOCK)) {
      let data;
      try {
        data = yaml.load(m[1]);
      } catch {
        continue;
      }
      if (!data || typeof data !== "object" || data.custom !== true || typeof data.id !== "string") continue;
      const cls = String(data.selector ?? "").replace(/^\./, "");
      const keys = Array.isArray(data.only) ? data.only.map(String).filter((key) => KEYS.includes(key)) : [];
      found.push({ id: data.id, name: String(data.name ?? data.id), cls, keys, start: m.index, end: m.index + m[0].length });
    }
    return found;
  }

  const cleanName = (name) => String(name ?? "").replace(/\*\/|[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

  function slug(name) {
    const text = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return /^[a-z]/.test(text) ? text : `s${text}`.replace(/-+$/, "") || "style";
  }

  // the text of the block of a style
  function block({ id, name, cls, keys }) {
    const ordered = KEYS.filter((key) => keys.includes(key));
    return `/* @settings
name: ${JSON.stringify(name)}
id: ${id}
custom: true
use: text-style
selector: ${JSON.stringify(`.${cls}`)}
units: { size: em, space-before: em, space-after: em }
only: ${JSON.stringify(ordered)}
*/
`;
  }

  const replaceBlock = (css, style, text) => css.slice(0, style.start) + text + css.slice(style.end);

  // Adds a style without properties. Returns { css, id, cls }, or { error }. `template` is the style sheet of the
  // template, whose classes are not taken either.
  function add(css, name, template = "") {
    const clean = cleanName(name);
    if (!clean) return { error: "Give the style a name." };
    const existing = list(css);
    const base = slug(clean);
    // a class that the style sheet already uses (the built-in `note` or `theorem`, say) would change it
    const taken = (name) =>
      existing.some((style) => style.cls === name) || new RegExp(`\\.${name}(?![\\w-])`).test(`${css}\n${template}`);
    let cls = base;
    if (taken(cls)) cls = `${base}-style`;
    for (let n = 2; taken(cls); n++) cls = `${base}-style-${n}`;
    const id = `style-${cls}`;
    const text = block({ id, name: clean, cls, keys: [] });
    return { css: `${String(css).trimEnd()}\n\n${text}`.trimStart(), id, cls };
  }

  const find = (css, id) => list(css).find((style) => style.id === id);

  function setKeys(css, id, keys) {
    const style = find(css, id);
    return style ? replaceBlock(css, style, block({ ...style, keys: keys.filter((key) => KEYS.includes(key)) })) : css;
  }

  function rename(css, id, name) {
    const style = find(css, id);
    const clean = cleanName(name);
    return style && clean ? replaceBlock(css, style, block({ ...style, name: clean })) : css;
  }

  function remove(css, id) {
    const style = find(css, id);
    if (!style) return css;
    const before = css.slice(0, style.start).replace(/\n+$/, "");
    const after = css.slice(style.end).replace(/^\n+/, "");
    return !before ? after : after ? `${before}\n\n${after}` : `${before}\n`;
  }

  // Styles used to be appended to the template. Moves them to the custom CSS: { template, customCss }.
  // `known` are the templates that the rest is compared with, to get back exactly the one it was.
  function separate(template, customCss = "", known = []) {
    const styles = list(template);
    if (!styles.length) return { template, customCss };
    const blocks = styles.map(({ start, end }) => template.slice(start, end).trimEnd());
    const rest = styles.reduce((css, { id }) => remove(css, id), template);
    return {
      template: known.find((css) => css.trim() === rest.trim()) ?? rest,
      customCss: `${blocks.join("\n\n")}\n${customCss.trim() ? `\n${customCss}` : ""}`,
    };
  }

  return { KEYS, TITLES, list, add, setKeys, rename, remove, separate };
});
