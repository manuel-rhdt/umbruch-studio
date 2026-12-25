// What the front matter of a document has and what its template takes from it, for the Style sidebar and the
// command line; and where a field stands in the text, to go to it or to add one.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./markdown.js"), require("./template.js"));
  else root.HeliumFrontMatter = factory(root.HeliumMarkdown, root.HeliumTemplate);
})(typeof self !== "undefined" ? self : this, function (markdown, templates) {
  "use strict";

  // the fields that the Studio reads itself, whatever the template
  const GENERAL = ["lang", "bibliography", "csl", "reference-section-title"];

  const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const isSet = (value) => value != null && value !== "" && !(Array.isArray(value) && !value.length);

  // the number of letters that are wrong, missing, extra or swapped with the next one
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  // the name that was probably meant, if any
  function nearest(name, names) {
    const [best] = names
      .map((other) => ({ other, d: distance(name.toLowerCase(), other.toLowerCase()) }))
      .filter(({ other, d }) => d <= Math.min(2, Math.floor(Math.min(name.length, other.length) / 3)))
      .sort((a, b) => a.d - b.d);
    return best?.other;
  }

  // { fields, general, unused, errors }
  //   fields    those that the template uses, in its order: [{ name, set, needs }]; `needs` are fields that are
  //             missing and without which the template does not show this one
  //   general   those of GENERAL: [{ name, set }]
  //   unused    fields that nothing uses: [{ name, meant }]; `author.orcid` is a part of a field
  function check(source, templateHtml) {
    const { meta, errors } = markdown.splitFrontMatter(source);
    const known = errors.length ? new Set(locate(source).map(({ name }) => name)) : null; // not valid YAML: from the text
    const set = (name) => (known ? known.has(name) : Object.hasOwn(meta, name) && isSet(meta[name]));
    let used = [];
    try {
      used = templates.variables(templateHtml).filter(({ name }) => name !== "body" && name !== "toc");
    } catch {
      return { fields: [], general: GENERAL.map((name) => ({ name, set: set(name) })), unused: [], errors }; // the log reports the template
    }
    const names = [...new Set([...used.map(({ name }) => name), ...GENERAL])];
    const unused = [];
    const report = (name, candidates, prefix = "") => {
      const meant = nearest(name, candidates);
      unused.push({ name: prefix + name, ...(meant && { meant: prefix + meant }) });
    };
    for (const [name, value] of Object.entries(meta)) {
      const field = used.find((entry) => entry.name === name);
      if (!field) {
        if (!GENERAL.includes(name)) report(name, names.filter((other) => !set(other)));
        continue;
      }
      if (!field.keys.length) continue;
      const keys = new Set([value].flat().filter(isMap).flatMap((item) => Object.keys(item)));
      for (const key of keys) if (!field.keys.includes(key)) report(key, field.keys.filter((other) => !keys.has(other)), `${name}.`);
    }
    return {
      fields: used.filter(({ name }) => !GENERAL.includes(name))
        .map(({ name, needs }) => ({ name, set: set(name), needs: needs.filter((other) => !set(other)) })),
      general: GENERAL.map((name) => ({ name, set: set(name) })),
      unused,
      errors,
    };
  }

  // The fields as they stand in the text: [{ name, line, text }], `line` counted from 0 and `text` with the lines
  // that belong to the field. The YAML need not be valid.
  function locate(source) {
    const block = String(source).match(markdown.FRONT_MATTER);
    if (!block) return [];
    const fields = [];
    const lines = block[0].split(/\r?\n/);
    const open = lines.findIndex((line) => line.startsWith("---"));
    for (let i = open + 1; i < lines.length && !/^(?:---|\.\.\.)[ \t]*$/.test(lines[i]); i++) {
      const name = lines[i].match(/^([A-Za-z][\w-]*)[ \t]*:(?:[ \t]|$)/)?.[1];
      if (name) fields.push({ name, line: i, lines: [] });
      if (fields.length) fields.at(-1).lines.push(lines[i]);
    }
    return fields.map(({ name, line, lines }) => ({ name, line, text: lines.join("\n").trimEnd() }));
  }

  const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const SAMPLES = {
    title: () => "title: Title",
    subtitle: () => "subtitle: Subtitle",
    author: () => "author:\n  - name: Your Name\n    affiliation: Your Institute",
    date: () => `date: ${today()}`,
    abstract: () => "abstract: |\n  A short summary of the text.",
    lang: () => "lang: en",
    bibliography: () => "bibliography: assets/references.bib",
    csl: () => "csl: assets/style.csl",
    "reference-section-title": () => "reference-section-title: References",
  };

  // The source with the field `name` added: { source, line, ch }, the place where its value ends in its first line.
  // The value is `sample`, or that of the example document of the template, or a general one. The field goes after
  // those that come before it in `order`, the names in the order of the template.
  function add(source, name, { order = [], example = "", sample } = {}) {
    const text = sample ?? locate(example).find((field) => field.name === name)?.text ?? SAMPLES[name]?.() ?? `${name}: Text`;
    const added = text.split("\n");
    const block = source.match(markdown.FRONT_MATTER);
    const lines = block ? source.split("\n") : ["---", "---", "", ...source.split("\n")];
    const open = lines.findIndex((line) => line.startsWith("---"));
    const fields = block ? locate(source) : [];
    const rank = (other) => (order.includes(other) ? order.indexOf(other) : order.length);
    const before = fields.filter((field) => rank(field.name) <= rank(name)).at(-1);
    const line = before ? before.line + before.text.split("\n").length : open + 1;
    lines.splice(line, 0, ...added);
    const at = Math.min(1, added.length - 1);
    return { source: lines.join("\n"), line: line + at, ch: added[at].length };
  }

  return { GENERAL, check, locate, add };
});
