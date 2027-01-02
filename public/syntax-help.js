// The reference of the syntax that is shown under the editor. Each entry is a piece of text that can be inserted as it
// is: { name, text, block?, note?, field? }. A `block` gets lines of its own, and a `field` goes to the front matter.
// test/syntax-help.test.js checks that every one of them works.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumSyntaxHelp = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const FENCE = "`".repeat(3);
  const raw = String.raw;

  const GROUPS = [
    { name: "Text", entries: [
      { name: "Bold", text: "**bold**" },
      { name: "Italic", text: "*italic*" },
      { name: "Code", text: "`code`" },
      { name: "Link", text: "[text](https://example.org)" },
      { name: "Footnote", text: "^[The text of the note.]" },
      { name: "Small capitals", text: "[text]{.smallcaps}" },
      { name: "Highlighted", text: "[text]{.mark}" },
    ] },
    { name: "Structure", entries: [
      { name: "Section", block: true, text: "## Title of the section {#sec-name}" },
      { name: "Subsection", block: true, text: "### Title" },
      { name: "Section without a number", block: true, text: "## Title {.unnumbered}" },
      { name: "Appendix", block: true, text: "## Title {.appendix}" },
      { name: "List", block: true, text: "- one\n- two\n  - inside" },
      { name: "Numbered list", block: true, text: "1. first\n2. second" },
      { name: "Definitions", block: true, text: "Term\n: What it means." },
      { name: "Quotation", block: true, text: "> Somebody's words." },
      { name: "Code block", block: true, text: `${FENCE}python\nprint("Hello")\n${FENCE}` },
      { name: "Two columns", block: true, text: ":::: columns\n::: column\nLeft\n:::\n\n::: column\nRight\n:::\n::::" },
    ] },
    { name: "Math", entries: [
      { name: "In the text", text: raw`$e^{i\pi} = -1$` },
      { name: "Numbered equation", block: true, text: raw`$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$ {#eq-name}` },
      { name: "Several lines", block: true, text: raw`$$
\begin{aligned}
a &= b + c \\
  &= d
\end{aligned}
$$` },
      { name: "Macro", block: true, text: raw`$$
\newcommand{\R}{\mathbb{R}}
$$`, note: "For all formulas after it. Prints nothing." },
      { name: "Theorem", block: true, text: '::: {.theorem #thm-name title="Gauss"}\nThe statement.\n:::', note: "Also lemma, corollary, proposition, definition, example, remark" },
      { name: "Proof", block: true, text: "::: proof\nThe argument.\n:::" },
    ] },
    { name: "Figures and tables", entries: [
      { name: "Figure", block: true, text: "![The caption](assets/picture.png){#fig-name width=60%}", note: "Add the image in the Files panel" },
      { name: "Table", block: true, text: "::: {.table #tbl-name}\nThe caption\n\n| Name | Value |\n|------|------:|\n| one  |   1.5 |\n| two  |   2.5 |\n:::" },
      { name: "Note", block: true, text: "::: note\nSomething to know.\n:::", note: "Also tip, warning, important" },
    ] },
    { name: "References", entries: [
      { name: "To an equation, a figure, ...", text: "@eq-name", note: "By its {#...}: @sec-, @eq-, @fig-, @tbl-, @thm-" },
      { name: "Citation", text: "[@key]", note: "The key of a work in the bibliography" },
      { name: "Citation with a page", text: "[@key, p. 12]" },
      { name: "Author in the text", text: "@key" },
    ] },
    { name: "Your own", entries: [
      { name: "Block with a class", block: true, text: "::: mine\nSome text.\n:::", note: "Then .mine { ... } in the custom CSS" },
      { name: "Words with a class", text: "[some words]{.mine}" },
      { name: "HTML", block: true, text: '<p style="text-align: center">Some text</p>' },
    ] },
    { name: "Front matter", note: "Between two lines --- at the top. The Document panel has all fields that the style shows.", entries: [
      { name: "Title", field: "title", text: "title: A title with $x^2$" },
      { name: "Author", field: "author", text: "author:\n  - name: Ada Example\n    affiliation: University" },
      { name: "Date", field: "date", text: "date: 1 May 2027" },
      { name: "Abstract", field: "abstract", text: "abstract: |\n  Some paragraphs." },
      { name: "Language", field: "lang", text: "lang: de" },
      { name: "Bibliography", field: "bibliography", text: "bibliography: assets/refs.bib" },
    ] },
  ];

  function inside(block, start) {
    const lines = block.split("\n");
    const index = lines.findIndex((line) => line.trim() && !/^(?::{3,}|`{3,}|\$\$)/.test(line));
    return { line: start + index, ch: /^(?:[#>|!\[\s]+|[-:] |\d+\. |<[^>]*>)*/.exec(lines[index])[0].length };
  }

  // Where a block goes: after the paragraph or block of lines that the cursor is in, and never into the front matter.
  // Returns { line, ch, text, cursor }: where to insert which text, and the place { line, ch } to go on writing, at the
  // start of what the block says.
  function place(source, cursorLine, block) {
    const lines = source.split("\n");
    const end = lines[0]?.trim() === "---" ? lines.findIndex((line, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(line)) : -1;
    let line = Math.min(Math.max(cursorLine, end + 1), lines.length);
    let fence = null; // (a code block can have empty lines)
    for (let i = end + 1; i < lines.length && (i < line || fence || lines[i]?.trim()); i++) {
      const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i])?.[1];
      if (mark && !fence) fence = mark;
      else if (mark && mark.startsWith(fence)) fence = null;
      if (i >= line) line = i + 1;
    }
    const last = line >= lines.length;
    const at = last ? { line: lines.length - 1, ch: lines.at(-1).length } : { line, ch: 0 };
    const before = last ? (lines.at(-1).trim() ? "\n\n" : lines.length > 1 && lines.at(-2).trim() ? "\n" : "") : line > 0 && lines[line - 1].trim() ? "\n" : "";
    return { ...at, text: `${before}${block}\n${!last && lines[line].trim() ? "\n" : ""}`, cursor: inside(block, at.line + before.length) };
  }

  return { GROUPS, place };
});
