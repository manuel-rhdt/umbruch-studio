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
// The values of all settings are added after the template as one `:root` block. umbruch does not
// resolve var() in @page rules, so there the values are filled into the template's text instead.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("js-yaml"), require("./google-fonts.js"), require("./style-groups.js"));
  else root.HeliumStyles = factory(root.jsyaml, root.HeliumFonts, root.HeliumStyleGroups);
})(typeof self !== "undefined" ? self : this, function (yaml, fonts, groups) {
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
        custom: data.custom === true,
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
      default:
        return String(value);
    }
  }

  // Replaces var(--name) and var(--name, fallback) in the @page rules of the style sheet.
  function fillPageRules(css, variables) {
    const substitute = (text) =>
      text.replace(/var\(\s*--([\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (match, name, fallback) =>
        name in variables ? variables[name] : fallback !== undefined ? fallback.trim() : match,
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

  // The style sheet and the classes of <body> for a template and the values of its settings. For the custom CSS,
  // `inherited` are the template's variables (for @page), and the rules of the styles made in the sidebar come
  // first, so that what is written by hand wins.
  function build(template, values, { inherited = {}, rulesFirst = false } = {}) {
    const { sections } = parseTemplate(template);
    const resolved = resolve(sections, values);
    const variables = {};
    const classes = [];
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
          .filter(({ id }) => resolved[id] !== null && resolved[id] !== "inherit")
          .map(({ id, prop }) => `  ${prop}: ${cssValue(settingById.get(id), resolved[id])};`);
        return lines.length ? `/* ${section.name} */\n${section.group.selector} {\n${lines.join("\n")}\n}\n` : "";
      })
      .filter(Boolean);
    const declarations = Object.entries(variables).map(([name, value]) => `  --${name}: ${value};`);
    // the @settings comments are for the sidebar; the document does not need them
    const sheet = String(template).replace(/\/\*\s*@settings\b[\s\S]*?\*\/\n?/g, "");
    const rules = groupRules.join("\n");
    const text = fillPageRules(sheet, { ...inherited, ...variables }).trim();
    const css = `${rulesFirst ? [rules, text].filter(Boolean).join("\n") : `${text}\n${rules && `\n${rules}`}`}${
      declarations.length ? `\n/* the values of the settings */\n:root {\n${declarations.join("\n")}\n}\n` : ""
    }`;
    return { css, classes, variables };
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
:where(.csl-hanging-indent) > .csl-entry { padding-left: 2em; text-indent: -2em; }
:where(.csl-align-flush, .csl-align-margin) .csl-left-margin { display: inline-block; width: var(--csl-label-width, 2ch); }
:where(.csl-align-flush, .csl-align-margin) .csl-right-inline { display: inline; }
body main .bibliography > h2 { counter-increment: none; }
body main .bibliography > h2::before { content: none; }
`;

  function documentParts(bodyHtml, template, values, title, lang, stylesheetHref, extraCss = "", customCss = "") {
    const { css, classes, variables } = build(template, values);
    const custom = build(customCss, values, { inherited: variables, rulesFirst: true });
    classes.push(...custom.classes);
    const defaults = (bodyHtml.includes('class="footnote"') ? footnoteCss : "") +
      (bodyHtml.includes('class="syntax-') ? syntaxCss : "") +
      (bodyHtml.includes('class="csl-bib-body') ? cslCss : "");
    const stylesheet = defaults + css + extraCss + custom.css;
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
    return { html, css: stylesheet };
  }

  function buildDocument(bodyHtml, template, values, title, lang) {
    return documentParts(bodyHtml, template, values, title, lang).html;
  }

  return { parseTemplate, defaults, resolve, check, build, fillPageRules, buildDocument, documentParts };
});
