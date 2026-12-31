// Style templates: a template is a style sheet whose `/* @settings ... */` comments declare the
// settings that the Style sidebar shows. The format is a subset of the one of Obsidian's Style Settings
// plugin (https://github.com/mgmeyers/obsidian-style-settings): each comment is a YAML document with a
// `name`, an `id`, optionally `collapsed: true`, and a list of `settings`:
//
//   variable-number        number, written as the custom property --<id> with `format` as its unit
//                          (`default`, `min`, `max`, `step`, `format`)
//   variable-number-slider the same, shown as a slider
//   variable-select        one of `options` (strings, or { label, value }), written as --<id>;
//                          with `fonts: true` the Google Fonts families of google-fonts.js are added
//   variable-color         a #rrggbb colour, written as --<id>
//   variable-text          free text, written as --<id> (in quotes with `quotes: true`)
//   class-toggle           a checkbox that puts the class <id> on <body>
//   class-select           one of `options`, whose value is a class put on <body>
//                          (`allowEmpty: true` adds a "None" choice)
//   heading, info-text     a subheading (`title`) and a note (`description`) in the sidebar
//
// A block may also say `use: text-style` to get a whole range of settings and their CSS rule (see
// style-groups.js). Number and colour settings with `optional: true` may be unset (null): they then
// write nothing.
//
// Every setting has an `id` and a `title`, and may have a `description` (a tooltip).
//
// The defaults of all settings are added after the template as one `:root` block. The custom CSS of the document
// follows and holds the values that were changed, `:root { --size: 12pt; }`: the sidebar writes them there. A class is
// written there too, as `--numbered: no` and `--page-numbers: left`. CSS has container style queries to choose rules
// by such a value; umbruch does not know them yet, so they are read here and the class is put on <body>.
// In @page rules the values are filled into the text of the template.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("js-yaml"), require("./google-fonts.js"), require("./style-groups.js"), require("./css-variables.js"));
  else root.HeliumStyles = factory(root.jsyaml, root.HeliumFonts, root.HeliumStyleGroups, root.HeliumCssVariables);
})(typeof self !== "undefined" ? self : this, function (yaml, fonts, groups, cssVariables) {
  "use strict";

  const VALUE_TYPES = new Set([
    "variable-number",
    "variable-number-slider",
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

  // Checks one setting of a @settings block; returns the cleaned-up setting or an error message.
  function checkSetting(raw) {
    if (!raw || typeof raw !== "object") return "a setting is not a mapping";
    const type = raw.type;
    const title = raw.title == null ? "" : String(raw.title);
    const description = raw.description == null ? "" : String(raw.description);
    if (DECORATION_TYPES.has(type)) return { type, title, description, level: raw.level };
    if (!VALUE_TYPES.has(type)) return `"${raw.id ?? title}": unsupported type "${type}"`;
    if (typeof raw.id !== "string" || !ID.test(raw.id)) return `"${title}": the id must be a CSS identifier`;
    const setting = { type, id: raw.id, title: title || raw.id, description, group: Boolean(raw.group) };

    switch (type) {
      case "variable-number":
      case "variable-number-slider":
        setting.min = isNumber(raw.min) ? raw.min : type === "variable-number-slider" ? 0 : -Infinity;
        setting.max = isNumber(raw.max) ? raw.max : type === "variable-number-slider" ? 100 : Infinity;
        setting.step = isNumber(raw.step) && raw.step > 0 ? raw.step : 1;
        setting.format = raw.format == null ? "" : String(raw.format);
        setting.optional = Boolean(raw.optional);
        if (setting.optional && (raw.default == null || raw.default === "")) setting.default = null;
        else if (!isNumber(raw.default)) return `"${setting.id}": the default must be a number`;
        else setting.default = Math.min(setting.max, Math.max(setting.min, raw.default));
        break;
      case "variable-select":
      case "class-select":
        setting.options = options(raw.options);
        if (type === "variable-select" && raw.fonts && fonts) setting.options = options([...setting.options, ...fonts.options()]);
        if (type === "class-select") {
          if (setting.options.some((o) => o.value && !ID.test(o.value))) return `"${setting.id}": an option is not a class name`;
          if (raw.allowEmpty && !setting.options.some((o) => o.value === "")) setting.options.unshift({ value: "", label: "None" });
        }
        if (!setting.options.length) return `"${setting.id}": no options`;
        setting.default = setting.options.some((o) => o.value === String(raw.default ?? ""))
          ? String(raw.default)
          : setting.options[0].value;
        break;
      case "variable-color":
        setting.optional = Boolean(raw.optional);
        setting.default = /^#[0-9a-f]{6}$/i.test(raw.default) ? raw.default.toLowerCase() : setting.optional ? null : "#000000";
        break;
      case "variable-text":
        setting.quotes = Boolean(raw.quotes);
        setting.default = raw.default == null ? "" : String(raw.default);
        break;
      case "class-toggle":
        setting.default = Boolean(raw.default);
        break;
    }
    return setting;
  }

  // Reads the @settings comments of a template: { sections, errors }. A block or setting with an
  // error is left out, and the rest is still used.
  function parseTemplate(css) {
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
      let raws = Array.isArray(data.settings) ? data.settings : [];
      if (data.use !== undefined) {
        const expanded = groups ? groups.expand(String(data.use), data, section.id) : "style groups are not loaded";
        if (typeof expanded === "string") errors.push(`${section.name}: ${expanded}`);
        else {
          raws = [...expanded.settings.map((setting) => ({ ...setting, group: true })), ...raws];
          section.group = expanded.group;
        }
      }
      for (const raw of raws) {
        const setting = checkSetting(raw);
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

  function defaults(sections) {
    return Object.fromEntries(valueSettings(sections).map((setting) => [setting.id, setting.default]));
  }

  // A valid value for the setting, or undefined.
  function check(setting, value) {
    switch (setting.type) {
      case "variable-number":
      case "variable-number-slider":
        if (value === null && setting.optional) return null;
        return isNumber(value) ? Math.min(setting.max, Math.max(setting.min, value)) : undefined;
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

  // The values the template's settings have: the saved ones where they are valid, else the defaults.
  function resolve(sections, saved) {
    const result = defaults(sections);
    if (!saved || typeof saved !== "object") return result;
    for (const setting of valueSettings(sections)) {
      const value = check(setting, saved[setting.id]);
      if (value !== undefined) result[setting.id] = value;
    }
    return result;
  }

  const cssString = (text) => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\a ")}"`;

  // the CSS text of a custom property's value
  function cssValue(setting, value) {
    switch (setting.type) {
      case "variable-number":
      case "variable-number-slider":
        return `${Math.round(value * 10000) / 10000}${setting.format}`;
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
    cssVariables.write(css, setting.id, value === null || value === setting.default ? null : cssValue(setting, value));

  // The custom CSS without the values of any setting
  const resetCss = (sections, css) => valueSettings(sections).reduce((text, { id }) => cssVariables.write(text, id, null), css);

  // Documents used to have the values on their own, in `styleValues`: this puts them into the custom CSS.
  function adoptValues(doc) {
    const { styleValues, ...rest } = doc;
    if (!styleValues) return doc;
    const { sections } = parseTemplate(doc.template);
    const { texts } = readCss(sections, doc.customCss ?? "");
    let customCss = doc.customCss ?? "";
    for (const setting of valueSettings(sections)) {
      const value = check(setting, styleValues[setting.id]);
      if (value !== undefined && !Object.hasOwn(texts, setting.id)) customCss = writeCss(customCss, setting, value);
    }
    return { ...rest, customCss };
  }

  // The settings in the order of the sidebar: { own, common }. The options that are about any document come under the
  // same names and in the same order for every template that has them. The others belong to the template.
  const COMMON = {
    Page: ["page-size", "margin-top", "margin-bottom", "margin-left", "margin-right", "page-numbers"],
    Text: ["font", "size", "line-height", "align", "hyphenate", "indent", "paragraph-spacing", "accent", "text-color", "link-color", "link-underline"],
    Headings: ["numbered", "heading-font", "heading-color", "title-size", "section-size", "subsection-size"],
    Code: ["code-font", "code-size", "code-background"],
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

  // The style sheet and the classes of <body> for a template, the values of its settings and the custom CSS, whose
  // values count more: { css, classes, errors }
  function build(template, values, customCss = "") {
    const { sections } = parseTemplate(template);
    const custom = readCss(sections, customCss);
    const resolved = { ...resolve(sections, values), ...custom.values };
    const variables = {};
    const classes = [];
    const errors = valueSettings(sections)
      .filter(({ type, id }) => /^class-/.test(type) && Object.hasOwn(custom.texts, id) && !Object.hasOwn(custom.values, id))
      .map((setting) => {
        const possible = setting.type === "class-toggle" ? ["yes", "no"] : setting.options.map(({ value }) => cssValue(setting, value));
        return `custom.css: --${setting.id}: ${custom.texts[setting.id].slice(0, 60)} is not possible; it can be ${possible.join(", ")}`;
      });
    for (const setting of valueSettings(sections)) {
      const value = resolved[setting.id];
      if (setting.type === "class-toggle") {
        if (value) classes.push(setting.id);
      } else if (setting.type === "class-select") {
        if (value) classes.push(value);
      } else if (value !== null && !(setting.group && value === "inherit")) {
        variables[setting.id] = cssValue(setting, value);
      }
    }
    // the rules of the style groups: the declarations of the settings that have a value
    const settingById = new Map(valueSettings(sections).map((setting) => [setting.id, setting]));
    const groupRules = sections
      .filter((section) => section.group)
      .map((section) => {
        const lines = section.group.entries
          .filter(({ id }) => Object.hasOwn(custom.texts, id) || (resolved[id] !== null && resolved[id] !== "inherit"))
          .map(({ id, prop }) => `  ${prop}: ${custom.texts[id] ?? cssValue(settingById.get(id), resolved[id])};`);
        return lines.length ? `/* ${section.name} */\n${section.group.selector} {\n${lines.join("\n")}\n}\n` : "";
      })
      .filter(Boolean);
    const declarations = Object.entries(variables).map(([name, value]) => `  --${name}: ${value};`);
    // the @settings comments are for the sidebar; the document does not need them
    const sheet = String(template).replace(/\/\*\s*@settings\b[\s\S]*?\*\/\n?/g, "");
    const css = `${fillPageRules(sheet, { ...variables, ...custom.declared }).trimStart().trimEnd()}\n${
      groupRules.length ? `\n${groupRules.join("\n")}` : ""
    }${
      declarations.length ? `\n/* the values of the settings */\n:root {\n${declarations.join("\n")}\n}\n` : ""
    }`;
    return { css, classes, errors };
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

  function documentParts(bodyHtml, template, values, title, lang, stylesheetHref, extraCss = "") {
    const { css, classes, errors } = build(template, values, extraCss);
    const defaults = (bodyHtml.includes('class="footnote"') ? footnoteCss : "") +
      (bodyHtml.includes('class="syntax-') ? syntaxCss : "") +
      (bodyHtml.includes('class="csl-bib-body') ? cslCss : "");
    const stylesheet = defaults + css + extraCss;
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

  function buildDocument(bodyHtml, template, values, title, lang) {
    return documentParts(bodyHtml, template, values, title, lang).html;
  }

  return { parseTemplate, defaults, resolve, check, readCss, writeCss, resetCss, adoptValues, arrange, cssValue, build, fillPageRules, buildDocument, documentParts };
});
