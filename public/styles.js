// A style is a style sheet. Two kinds of comments in it, both YAML, are for the Studio:
//
//   /* @style                            what the chooser and the Document panel show
//   name: Book
//   description: Chapters on left and right pages.
//   fields: [title, author, date]        the fields of the front matter that the style shows
//   */
//
//   /* @settings ... */                  the options that the Style panel shows, in the format of Obsidian's Style
//                                        Settings plugin (https://github.com/mgmeyers/obsidian-style-settings), or a
//                                        subset of it: a `name`, an `id` and a list of `settings`
//
//   variable-number        a number with `format` as its unit (`min`, `max`, `step`, `format`)
//   variable-number-slider the same, shown as a slider
//   variable-length        a length in any unit, such as 25mm, 1in or calc(10mm + 1em); `min`, `max` and `step` are in the
//                          unit `format`, which a number without a unit gets as well
//   variable-select        one of `options` (strings, or { label, value });
//                          with `fonts: true` the families of web-fonts.js are added, with `fonts: monospace` or
//                          `fonts: math` those of that kind
//   variable-color         a #rrggbb colour
//   variable-text          free text (in quotes with `quotes: true`)
//   class-toggle           yes or no; with yes, <body> has the class <id>
//   class-select           one of `options`, whose value is a class for <body>, written without the <id>- it can begin
//                          with (`allowEmpty: true` adds "none")
//   heading, info-text     a subheading (`title`) and a note (`description`) in the sidebar
//
// Every setting has an `id` and a `title`, and may have a `description` (a tooltip). It is the custom property --<id>,
// and its default is the value that the style gives it, `:root { --size: 11pt; }`. A number or colour with
// `optional: true` need not have one. The custom CSS of the document follows and holds the values that were changed:
// the sidebar writes them there.
//
// CSS has container style queries to choose rules by a custom property, which the newest umbruch knows too; the classes
// on <body> do the same for older ones. In @page rules the values are filled into the text, because the `content` of
// a margin box cannot have var() in umbruch.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("js-yaml"), require("./web-fonts.js"), require("./css-variables.js"));
  else root.HeliumStyles = factory(root.jsyaml, root.HeliumFonts, root.HeliumCssVariables);
})(typeof self !== "undefined" ? self : this, function (yaml, fonts, cssVariables) {
  "use strict";

  const VALUE_TYPES = new Set([
    "variable-number",
    "variable-number-slider",
    "variable-length",
    "variable-select",
    "variable-color",
    "variable-text",
    "class-toggle",
    "class-select",
  ]);
  const DECORATION_TYPES = new Set(["heading", "info-text"]);
  const ID = /^[A-Za-z_][\w-]*$/;
  const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

  // [{ value, label }] from a list of strings or { label, value } objects
  function options(list) {
    if (!Array.isArray(list)) return [];
    return list
      .map((option) =>
        option && typeof option === "object"
          ? { value: String(option.value ?? ""), label: String(option.label ?? option.value ?? ""), group: option.group }
          : { value: String(option), label: String(option) },
      )
      .filter((option, i, all) => all.findIndex((other) => other.value === option.value) === i);
  }

  // Lengths. Of each unit: how many millimetres it is, if it is always the same, and a good step for the arrow keys
  const UNITS = {
    mm: [1, 1], cm: [10, 0.1], in: [25.4, 0.05], pc: [25.4 / 6, 0.25], pt: [25.4 / 72, 1], px: [25.4 / 96, 1],
    em: [null, 0.05], rem: [null, 0.05], ex: [null, 0.1], ch: [null, 0.1], vw: [null, 1], vh: [null, 1],
  };
  const LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z]*)$/i;
  const rounded = (number) => Math.round(number * 10000) / 10000;

  // calc() and the like, with its brackets closed; the browser knows whether the rest is right, and umbruch says it if not
  function isMath(text) {
    if (!/^(?:calc|min|max|clamp)\([\w\s.,+*/%()-]+\)$/i.test(text)) return false;
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0 && i < text.length - 1) return false;
    }
    return depth === 0 && (typeof CSS === "undefined" || !CSS.supports || CSS.supports("width", text));
  }

  // { number, unit } of a length, or undefined. Only 0 can be without a unit.
  function parseLength(text) {
    const [, number, unit] = LENGTH.exec(text) ?? [];
    if (number === undefined || (unit ? !Object.hasOwn(UNITS, unit.toLowerCase()) : Number(number) !== 0)) return undefined;
    return { number: Number(number), unit: unit.toLowerCase() };
  }

  // What somebody typed for a length: { value } as CSS, or { error }. A number without a unit gets that of `before`,
  // the value until now. The limits are not known for a unit that depends on the font or the page, nor for calc().
  function typedLength(setting, typed, before = "") {
    const text = typed.trim();
    if (isMath(text)) return { value: text };
    const [, number, typedUnit] = LENGTH.exec(text.replace(/^([+-]?\d*),(\d+)/, "$1.$2").replace(/\s+(?=[a-z]+$)/i, "")) ?? [];
    const unit = (typedUnit || parseLength(before)?.unit || setting.format).toLowerCase();
    if (number === undefined || !Object.hasOwn(UNITS, unit)) return { error: "Not a length, such as 25mm or 1in" };
    const [size] = UNITS[unit];
    const [own] = UNITS[setting.format];
    const factor = unit === setting.format ? 1 : size && own ? size / own : null;
    const inRange = factor ? number * factor >= setting.min - 1e-6 && number * factor <= setting.max + 1e-6 : setting.min < 0 || number >= 0;
    if (!inRange) return { error: setting.max === Infinity || !factor ? `At least ${setting.min}${setting.format}` : `From ${setting.min}${setting.format} to ${setting.max}${setting.format}` };
    return { value: `${rounded(Number(number))}${unit}` };
  }

  // The length one step up (1) or down (-1), in its own unit, or undefined if there is none
  function stepLength(setting, text, direction) {
    const length = parseLength(text);
    if (!length) return undefined;
    const unit = length.unit || setting.format;
    const step = (UNITS[unit][1] * setting.step) / UNITS[setting.format][1];
    return typedLength(setting, `${rounded(length.number + direction * step)}${unit}`).value;
  }

  // Checks one setting of a @settings block; returns the cleaned-up setting or an error message. `declared` are the
  // custom properties of the style, which have the defaults.
  function checkSetting(raw, declared) {
    if (!raw || typeof raw !== "object") return "a setting is not a mapping";
    const type = raw.type;
    const title = raw.title == null ? "" : String(raw.title);
    const description = raw.description == null ? "" : String(raw.description);
    if (DECORATION_TYPES.has(type)) return { type, title, description, level: raw.level };
    if (!VALUE_TYPES.has(type)) return `"${raw.id ?? title}": unsupported type "${type}"`;
    if (typeof raw.id !== "string" || !ID.test(raw.id)) return `"${title}": the id must be a CSS identifier`;
    const setting = { type, id: raw.id, title: title || raw.id, description };

    switch (type) {
      case "variable-number":
      case "variable-number-slider":
      case "variable-length":
        setting.min = isNumber(raw.min) ? raw.min : type === "variable-number-slider" ? 0 : -Infinity;
        setting.max = isNumber(raw.max) ? raw.max : type === "variable-number-slider" ? 100 : Infinity;
        setting.step = isNumber(raw.step) && raw.step > 0 ? raw.step : 1;
        setting.format = raw.format == null ? "" : String(raw.format);
        setting.optional = Boolean(raw.optional);
        if (type === "variable-length" && !Object.hasOwn(UNITS, setting.format)) return `"${setting.id}": the format must be a unit such as mm`;
        break;
      case "variable-select":
      case "class-select":
        setting.options = options(raw.options);
        if (type === "variable-select" && raw.fonts && fonts) setting.options = options([...setting.options, ...fonts.options(raw.fonts === true ? undefined : raw.fonts)]);
        if (type === "class-select") {
          if (setting.options.some((o) => o.value && !ID.test(o.value))) return `"${setting.id}": an option is not a class name`;
          if (raw.allowEmpty && !setting.options.some((o) => o.value === "")) setting.options.unshift({ value: "", label: "None" });
        }
        if (!setting.options.length) return `"${setting.id}": no options`;
        break;
      case "variable-color":
        setting.optional = Boolean(raw.optional);
        break;
      case "variable-text":
        setting.quotes = Boolean(raw.quotes);
        break;
    }
    if (!Object.hasOwn(declared, setting.id)) {
      if (!setting.optional) return `"${setting.id}": the style does not set --${setting.id} in :root`;
      setting.default = null;
      return setting;
    }
    setting.default = fromCss(setting, declared[setting.id]);
    return setting.default === undefined ? `"${setting.id}": ${declared[setting.id]} is not one of its values` : setting;
  }

  // What a style says about itself: { name, description, fields }, each only if it does
  function describe(css) {
    const about = {};
    for (const [, text] of String(css).matchAll(/\/\*\s*@style\b([\s\S]*?)\*\//g)) {
      let data;
      try {
        data = yaml.load(text);
      } catch {
        continue; // the style works without it
      }
      for (const key of ["name", "description"]) if (data?.[key] != null) about[key] = String(data[key]);
      if (Array.isArray(data?.fields)) about.fields = data.fields.map(String);
    }
    return about;
  }

  // Reads the @settings comments of a style: { sections, errors }. A block or setting with an
  // error is left out, and the rest is still used.
  function parseSettings(css) {
    const declared = cssVariables.read(String(css));
    const sections = [];
    const errors = [];
    const ids = new Set();
    const blocks = String(css).matchAll(/\/\*\s*@settings\b([\s\S]*?)\*\//g);
    for (const [, text] of blocks) {
      let data;
      try {
        data = yaml.load(text);
      } catch (err) {
        errors.push(`@settings: ${err.reason || err.message}${err.mark ? ` (line ${err.mark.line + 1})` : ""}`);
        continue;
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        errors.push("@settings: expected a mapping with name, id and settings");
        continue;
      }
      const section = {
        id: String(data.id ?? `section-${sections.length + 1}`),
        name: String(data.name ?? data.id ?? "Settings"),
        collapsed: Boolean(data.collapsed),
        settings: [],
      };
      for (const raw of Array.isArray(data.settings) ? data.settings : []) {
        const setting = checkSetting(raw, declared);
        if (typeof setting === "string") errors.push(`${section.name}: ${setting}`);
        else if (setting.id && ids.has(setting.id)) errors.push(`${section.name}: "${setting.id}" is declared twice`);
        else {
          if (setting.id) ids.add(setting.id);
          section.settings.push(setting);
        }
      }
      sections.push(section);
    }
    return { sections, errors };
  }

  const valueSettings = (sections) => sections.flatMap((section) => section.settings.filter((s) => s.id));

  // A valid value for the setting, or undefined.
  function check(setting, value) {
    switch (setting.type) {
      case "variable-number":
      case "variable-number-slider":
        if (value === null && setting.optional) return null;
        return isNumber(value) ? Math.min(setting.max, Math.max(setting.min, value)) : undefined;
      case "variable-length": // (a number is from an older document)
        if (value === null && setting.optional) return null;
        if (isNumber(value)) return cssValue(setting, Math.min(setting.max, Math.max(setting.min, value)));
        return typeof value === "string" ? typedLength(setting, value).value : undefined;
      case "variable-select":
      case "class-select":
        return setting.options.some((o) => o.value === value) ? value : undefined;
      case "variable-color":
        if (value === null && setting.optional) return null;
        return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
      case "variable-text":
        return typeof value === "string" ? value : undefined;
      case "class-toggle":
        return typeof value === "boolean" ? value : undefined;
    }
    return undefined;
  }

  const cssString = (text) => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\a ")}"`;

  // the CSS text of a custom property's value
  function cssValue(setting, value) {
    switch (setting.type) {
      case "variable-number":
      case "variable-number-slider":
        return `${rounded(value)}${setting.format}`;
      case "variable-length":
        return isNumber(value) ? `${rounded(value)}${setting.format}` : value;
      case "variable-text":
        return setting.quotes ? cssString(value) : value;
      case "class-toggle":
        return value ? "yes" : "no";
      case "class-select":
        return !value ? "none" : value.startsWith(`${setting.id}-`) ? value.slice(setting.id.length + 1) : value;
      default:
        return String(value);
    }
  }

  // The value of a setting from its CSS text, or undefined if it is one that the setting does not have (`1.2cm` for a
  // number of points): then it is still good for the custom property, but the sidebar can only show the text.
  const sameText = (text) => text.replace(/\s*,\s*/g, ",").replace(/\s+/g, " ").replace(/'/g, '"').trim().toLowerCase();
  function fromCss(setting, text) {
    switch (setting.type) {
      case "variable-number":
      case "variable-number-slider": {
        const [, number, unit] = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i.exec(text) ?? [];
        return number !== undefined && (unit.toLowerCase() === setting.format.toLowerCase() || (!unit && Number(number) === 0)) ? Number(number) : undefined;
      }
      case "variable-length":
        return parseLength(text) || isMath(text) ? text : undefined;
      case "variable-color": {
        const hex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(text) ? text.toLowerCase() : undefined;
        return hex?.length === 4 ? `#${[...hex.slice(1)].map((digit) => digit + digit).join("")}` : hex;
      }
      case "variable-text": {
        const quoted = /^(["'])([^]*)\1$/.exec(text);
        return setting.quotes ? quoted?.[2].replace(/\\a /gi, "\n").replace(/\\(.)/g, "$1") : text;
      }
      case "class-toggle":
        return { yes: true, no: false }[text.toLowerCase()];
      default:
        return setting.options.find((option) => sameText(cssValue(setting, option.value)) === sameText(text))?.value;
    }
  }

  // What the custom CSS sets: { values, texts }, both by the id of the setting. `texts` has all of them, `values`
  // those that are one of the setting's own.
  function readCss(sections, css) {
    const declared = cssVariables.read(css);
    const values = {};
    const texts = {};
    for (const setting of valueSettings(sections)) {
      if (!Object.hasOwn(declared, setting.id)) continue;
      texts[setting.id] = declared[setting.id];
      const value = fromCss(setting, declared[setting.id]);
      if (value !== undefined) values[setting.id] = value;
    }
    return { values, texts, declared };
  }

  // The custom CSS with another value of a setting. The default is not written.
  const writeCss = (css, setting, value) =>
    cssVariables.write(css, setting.id, value === null || cssValue(setting, value) === cssValue(setting, setting.default) ? null : cssValue(setting, value));

  // The custom CSS without the values of any setting
  const resetCss = (sections, css) => valueSettings(sections).reduce((text, { id }) => cssVariables.write(text, id, null), css);

  // Documents used to have the values on their own, `styleValues`: this puts them into the custom CSS.
  function adoptValues(styleCss, styleValues, customCss) {
    const { sections } = parseSettings(styleCss);
    const { texts } = readCss(sections, customCss);
    return valueSettings(sections).reduce((css, setting) => {
      const value = check(setting, styleValues[setting.id]);
      return value === undefined || Object.hasOwn(texts, setting.id) ? css : writeCss(css, setting, value);
    }, customCss);
  }

  // The settings in the order of the sidebar: { own, common }. The options that are about any document come under the
  // same names and in the same order for every style that has them. The others belong to the style.
  const COMMON = {
    Fonts: ["font", "heading-font", "math-font", "code-font"],
    Page: ["page-size", "margin-top", "margin-bottom", "margin-left", "margin-right", "page-numbers", "running-header", "contents"],
    Text: ["size", "line-height", "align", "hyphenate", "indent", "paragraph-spacing", "accent", "text-color", "link-color", "link-underline"],
    Headings: ["numbered", "heading-color", "title-size", "section-size", "subsection-size"],
    Code: ["code-size", "code-background"],
  };
  function arrange(sections) {
    const byId = new Map(valueSettings(sections).map((setting) => [setting.id, setting]));
    const common = Object.entries(COMMON)
      .map(([name, ids]) => ({ id: name.toLowerCase(), name, settings: ids.filter((id) => byId.has(id)).map((id) => byId.get(id)) }))
      .filter(({ settings }) => settings.length);
    const isCommon = new Set(Object.values(COMMON).flat());
    const own = sections
      .map((section) => ({ ...section, settings: section.settings.filter(({ id }) => !id || !isCommon.has(id)) }))
      .filter(({ settings }) => settings.some(({ id }) => id));
    return { own, common };
  }

  // Replaces var(--name) and var(--name, fallback) in the @page rules of the style sheet. A value can be the one of
  // another setting, var(--font).
  function fillPageRules(css, variables) {
    const substitute = (text, inside = []) =>
      text.replace(/var\(\s*--([\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (match, name, fallback) =>
        name in variables && !inside.includes(name) ? substitute(variables[name], [...inside, name])
          : fallback !== undefined ? fallback.trim() : match,
      );
    let out = "";
    let at = 0;
    for (const m of css.matchAll(/@page\b[^{]*\{/g)) {
      if (m.index < at) continue; // inside a rule already handled
      let depth = 0;
      let end = m.index + m[0].length - 1;
      for (; end < css.length; end++) {
        if (css[end] === "{") depth++;
        else if (css[end] === "}" && --depth === 0) break;
      }
      out += css.slice(at, m.index) + substitute(css.slice(m.index, end + 1));
      at = end + 1;
    }
    return out + css.slice(at);
  }

  // The whole style sheet and the classes of <body>, from the style and the custom CSS after it: { css, classes, errors }
  function build(style, customCss = "") {
    const settings = valueSettings(parseSettings(style).sections);
    const custom = readCss([{ settings }], customCss);
    const classes = [];
    const errors = [];
    for (const setting of settings.filter(({ type }) => /^class-/.test(type))) {
      const { id, type } = setting;
      const value = custom.values[id] ?? setting.default;
      if (value) classes.push(type === "class-toggle" ? id : value);
      if (Object.hasOwn(custom.texts, id) && !Object.hasOwn(custom.values, id)) {
        const possible = type === "class-toggle" ? ["yes", "no"] : setting.options.map((option) => cssValue(setting, option.value));
        errors.push(`custom.css: --${id}: ${custom.texts[id].slice(0, 60)} is not possible; it can be ${possible.join(", ")}`);
      }
    }
    // the comments for the Studio are not needed in the document
    const sheet = `${String(style).replace(/\/\*\s*@(?:settings|style)\b[\s\S]*?\*\/\n*/g, "").trim()}\n${customCss.trim() ? `\n${customCss.trim()}\n` : ""}`;
    return { css: fillPageRules(sheet, cssVariables.read(sheet)), classes, errors };
  }

  const escapeHtml = (text) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  // Defaults for the converter's generated markup, before the document's own stylesheet.
  const footnoteCss = `
:where(.footnote) { float: footnote; font-size: 0.85em; }
:where(.footnote)::footnote-call { content: attr(data-footnote-number); }
:where(.footnote)::footnote-marker { content: attr(data-footnote-number) ". "; }
:where(.footnote-ref) { font-size: 0.75em; line-height: 0; }
:where(.footnote-ref) a { color: inherit; text-decoration: none; }
:where(.footnote-block) { display: block; }
:where(.footnote-p) { margin: 0 0 0.3em 0; }
:where(.footnote-p:first-child) { display: inline; }
:where(.footnote-ul, .footnote-ol) { padding-left: 1.4em; }
:where(.footnote-ul) { list-style-type: disc; }
:where(.footnote-ol) { list-style-type: decimal; counter-reset: list-item; }
:where(.footnote-li) { display: list-item; }
:where(.footnote-blockquote, .footnote-dd) { margin-left: 1.4em; }
:where(.footnote-hr) { border-top: 0.5pt solid #999999; }
:where(.footnote-table) { display: table; }
:where(.footnote-thead) { display: table-header-group; }
:where(.footnote-tbody) { display: table-row-group; }
:where(.footnote-tr) { display: table-row; }
:where(.footnote-td, .footnote-th) { display: table-cell; }
:where(.footnote-th, .footnote-dt) { font-weight: bold; }
@page {
  @footnote { margin-top: 0.5em; border-top: 0.5pt solid #999999; padding-top: 0.35em; }
}
`;
  const syntaxCss = `
:where(.syntax-keyword, .syntax-qualifier) { color: #692e8c; }
:where(.syntax-string, .syntax-string-2) { color: #a31515; }
:where(.syntax-comment) { color: #3b683e; }
:where(.syntax-number, .syntax-atom) { color: #066a73; }
:where(.syntax-def, .syntax-builtin, .syntax-tag, .syntax-type) { color: #144e93; }
:where(.syntax-property, .syntax-attribute, .syntax-meta) { color: #755022; }
`;

  // the bibliography that citeproc-js writes (see citations.js); the heading is not a numbered section
  const cslCss = `
:where(.csl-bib-body) { margin: 0.5em 0 0; }
:where(.csl-entry) { margin: 0 0 var(--csl-entry-spacing, 0); }
:where(.csl-hanging-indent) .csl-entry { padding-left: 2em; text-indent: -2em; }
:where(.csl-align-flush, .csl-align-margin) .csl-left-margin { display: inline-block; width: var(--csl-label-width, 2ch); }
:where(.csl-align-flush, .csl-align-margin) .csl-right-inline { display: inline; }
body main section.bibliography.bibliography > h2 { counter-increment: none; }
body main section.bibliography.bibliography > h2::before { content: none; }
`;

  function documentParts(bodyHtml, style, customCss, title, lang, stylesheetHref) {
    const { css, classes, errors } = build(style, customCss);
    const defaults = (bodyHtml.includes('class="footnote"') ? footnoteCss : "") +
      (bodyHtml.includes('class="syntax-') ? syntaxCss : "") +
      (bodyHtml.includes('class="csl-bib-body') ? cslCss : "");
    const stylesheet = defaults + css;
    // Keep an inline option for the WASM renderer, which has no local stylesheet files.
    const styleTag = stylesheetHref ? `<link rel="stylesheet" href="${escapeHtml(stylesheetHref)}">`
      : `<style>\n${stylesheet.replace(/<\/(style)/gi, "<\\/$1")}</style>`;
    const html = `<!DOCTYPE html>
<html lang="${escapeHtml(lang || "en")}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title || "Document")}</title>
${styleTag}
</head>
<body${classes.length ? ` class="${escapeHtml(classes.join(" "))}"` : ""}>
${bodyHtml}</body>
</html>
`;
    return { html, css: stylesheet, errors };
  }

  return { describe, parseSettings, typedLength, stepLength, check, readCss, writeCss, resetCss, adoptValues, arrange, cssValue, build, fillPageRules, documentParts };
});
