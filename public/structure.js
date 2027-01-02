// The HTML of a document, the same for every style: a header with the fields of the front matter, the table of
// contents, and the text in <main>. A style decides which of it is on the page, where, and how it looks.
//
//   <header>
//     <div class="letterhead">           from: .name and .contact (address, phone, email)
//     <div class="address">              to: .return (the sender again) and .to
//     <p class="course">                 course
//     <h1 class="title">                 title
//     <p class="subtitle">               subtitle
//     <div class="authors">              author: a span.author for each, with .name, .affiliation and .email
//     <p class="date">, .due, .subject   date, due, subject
//     <div class="abstract">             abstract: an empty .abstract-title for the style to put a word on, and the text
//     <div class="field field-version">  any other field, here `version`; styles/blocks.css hides them
//   </header>
//   <nav class="toc">                    an empty .toc-title and the headings as nested lists
//   <main>                               the text
//
// Only what the document has is there.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumStructure = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // the fields with a place of their own, in their order, and the keys of those that are maps
  const FIELDS = {
    from: ["name", "address", "phone", "email"],
    to: [],
    course: [],
    title: [],
    subtitle: [],
    author: ["name", "affiliation", "email"],
    date: [],
    due: [],
    subject: [],
    abstract: [],
  };
  // the fields that the Studio reads itself, which are not part of the page
  const GENERAL = ["lang", "bibliography", "csl", "reference-section-title"];

  const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const listOf = (value) => (value == null || value === false ? [] : Array.isArray(value) ? value : [value]);
  const text = (value) => listOf(value).filter((item) => !isMap(item)).join(", ");
  const className = (name) => `field-${name.replace(/[^\w-]+/g, "-")}`;

  // A field without a place of its own, or such a key of an author: `tag` is the element, lists and maps are nested.
  function other(name, value, tag = "div") {
    const open = `<${tag} class="field ${className(name)}">`;
    if (value === false || value == null) return "";
    if (value === true) return `${open}</${tag}>\n`; // for `:has(.field-draft)`
    if (isMap(value)) return `${open}\n${Object.entries(value).map(([key, item]) => other(key, item, tag)).join("")}</${tag}>\n`;
    if (Array.isArray(value)) return `${open}\n${value.map((item) => other("item", item, tag)).join("")}</${tag}>\n`;
    return `${open}${value}</${tag}>\n`;
  }
  const others = (map, known, tag) =>
    Object.entries(map).filter(([name]) => !known.includes(name)).map(([name, value]) => other(name, value, tag)).join("");

  function sender(from) {
    const contact = [...listOf(from.address), text(from.phone), text(from.email)].filter(Boolean).join("<br>\n");
    return `<div class="letterhead">\n<div class="name">${text(from.name)}</div>\n<div class="contact">\n${contact}\n</div>\n${others(from, FIELDS.from)}</div>\n`;
  }
  const recipient = (to, from) => `<div class="address">\n${
    from ? `<div class="return">${[text(from.name), ...listOf(from.address)].filter(Boolean).join(" · ")}</div>\n` : ""
  }<div class="to">${listOf(to).join("<br>")}</div>\n</div>\n`;
  const author = (one) => `<span class="author">\n${
    FIELDS.author.filter((key) => text(one[key])).map((key) => `<span class="${key}">${text(one[key])}</span>\n`).join("")
  }${others(one, FIELDS.author, "span")}</span>\n`;

  // `variables` are those of pageVariables in markdown.js: the fields with their Markdown as HTML, `body` and `toc`.
  function page({ body, toc, ...fields }) {
    const from = isMap(fields.from) ? fields.from : text(fields.from) ? { name: fields.from } : undefined;
    const line = (name, tag = "p") => (text(fields[name]) ? `<${tag} class="${name}">${text(fields[name])}</${tag}>\n` : "");
    const header = [
      from ? sender(from) : "",
      text(fields.to) ? recipient(fields.to, from) : "",
      line("course"),
      line("title", "h1"),
      line("subtitle"),
      fields.author?.length ? `<div class="authors">\n${fields.author.map(author).join("")}</div>\n` : "",
      line("date"),
      line("due"),
      line("subject"),
      text(fields.abstract) ? `<div class="abstract">\n<div class="abstract-title"></div>\n${text(fields.abstract)}\n</div>\n` : "",
      others(fields, [...Object.keys(FIELDS), ...GENERAL]),
    ].join("");
    return `${header ? `<header>\n${header}</header>\n` : ""}${
      toc ? `<nav class="toc" role="doc-toc">\n<p class="toc-title"></p>\n${toc}</nav>\n` : ""
    }<main>\n${body}</main>\n`;
  }

  return { FIELDS, GENERAL, className, page };
});
