// A scientific article in two columns: the title, the authors and the abstract (from the front matter)
// span the page at the top, the text below is set in columns.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  // the figure of the example
  const box = (x, title, ...lines) => `
  <rect x="${x}" y="8" width="66" height="34" rx="3" fill="#f7eef1" stroke="#a3123f"/>
  <text x="${x + 33}" y="29" font-size="9.5" font-weight="bold" fill="#3a202e">${title}</text>${lines.map((line, i) => `
  <text x="${x + 33}" y="${55 + 10 * i}" font-size="7.5" fill="#444444">${line}</text>`).join("")}`;
  const arrow = (x) => `
  <path d="M${x} 25h12m-4 -3.5l4 3.5l-4 3.5" fill="none" stroke="#3a202e"/>`;
  const PIPELINE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 70" width="320" height="70" font-family="TeX Gyre Heros, Helvetica, Arial, sans-serif" text-anchor="middle">${
    box(1, "Markdown", "TeX math", "BibTeX")}${arrow(69)}${box(85, "HTML", "MathML", "CSS")}${arrow(153)}${
    box(169, "Layout", "lines, columns", "pages")}${arrow(237)}${box(253, "PDF", "and preview")}
</svg>
`;
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "article",
    name: "Article (two columns)",
    description: "A scientific article in one to three columns, with authors, affiliations and an abstract across the page.",
    css: String.raw`/* @settings
name: Layout
id: layout
settings:
  - title: "The front matter holds the title, the authors (with affiliation and email) and the abstract; they span the page above the columns."
    type: info-text
  - id: article-page-size
    title: Page size
    type: variable-select
    default: A4
    options:
      - { label: A4, value: A4 }
      - { label: US Letter, value: letter }
  - id: article-page-number
    title: Page numbers
    type: variable-select
    default: counter(page)
    options:
      - { label: Bottom center, value: counter(page) }
      - { label: None, value: none }
  - id: columns
    title: Columns
    type: variable-select
    default: "2"
    options:
      - label: One
        value: "1"
      - label: Two
        value: "2"
      - label: Three
        value: "3"
  - id: column-gap
    title: Column gap
    type: variable-number
    default: 7
    min: 2
    max: 20
    step: 0.5
    format: mm
  - id: column-rule
    title: Rule between columns
    type: class-toggle
    default: false
  - id: margin
    title: Page margins
    type: variable-number
    default: 20
    min: 10
    max: 40
    format: mm
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Termes", serif'
    options:
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
  - id: size
    title: Font size
    type: variable-number
    default: 10.5
    min: 8
    max: 12
    step: 0.5
    format: pt
  - id: line-height
    title: Line height
    type: variable-number
    default: 1.3
    min: 1
    max: 2
    step: 0.05
  - id: paragraph-spacing
    title: Paragraph spacing (without indent)
    type: variable-number
    default: 0.6
    min: 0
    max: 2
    step: 0.1
    format: em
  - id: article-alignment
    title: Text alignment
    type: variable-select
    default: justify
    options:
      - { label: Justified, value: justify }
      - { label: Left, value: left }
  - id: indent
    title: Paragraph indent
    type: class-toggle
    default: true
  - id: hyphenate
    title: Hyphenation
    type: class-toggle
    default: true
  - id: numbered
    title: Number the sections
    type: class-toggle
    default: true
*/

@page {
  size: var(--article-page-size);
  margin: var(--margin);
  @bottom-center { content: var(--article-page-number); font-family: var(--font); font-size: 9pt; }
}

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: #000000;
}
body.hyphenate p, body.hyphenate li { hyphens: auto; }

/* the front matter (title, authors, abstract) spans the page; the text in <main> is in columns */
main {
  columns: var(--columns);
  column-gap: var(--column-gap);
}
body.column-rule main { column-rule: 0.4pt solid #999999; }
header { text-align: center; margin-bottom: 7mm; }
header .title { margin: 0 0 3mm 0; font-size: calc(var(--size) * 1.7); line-height: 1.15; font-weight: bold; }
header .subtitle { margin: 0 0 3mm 0; font-size: calc(var(--size) * 1.2); text-align: center; }
header .authors { margin: 0 0 2mm 0; font-size: calc(var(--size) * 1.1); }
header .author { margin: 0 4mm; }
header .affiliation, header .email { font-size: calc(var(--size) * 0.85); font-style: italic; }
header .date { margin: 0; font-size: var(--size); text-align: center; }
header .abstract {
  margin: 5mm 12% 0 12%;
  font-size: calc(var(--size) * 0.92);
  text-align: justify;
}
header .abstract p { font-size: inherit; text-align: justify; margin: 0; }

p { margin: 0; text-align: var(--article-alignment); }
body.indent main p + p { text-indent: 1.2em; }
body:not(.indent) main p { margin-bottom: var(--paragraph-spacing); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: #1a4d8f; text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }

/* headings (the counters are those of the blocks at the end) */
body.numbered main h2::before { content: counter(section) ". "; }
body.numbered main h3::before { content: counter(section) "." counter(subsection) " "; }
h2, h3, h4 { font-weight: bold; text-align: left; line-height: 1.2; break-after: avoid; }
h2 { font-size: calc(var(--size) * 1.15); margin: 1.1em 0 0.45em 0; }
h3 { font-size: var(--size); margin: 0.9em 0 0.35em 0; }
h4 { font-size: var(--size); font-style: italic; font-weight: normal; margin: 0.8em 0 0.3em 0; }

ul, ol { margin: 0.4em 0; padding-left: 1.4em; }
blockquote { margin: 0.5em 1em; font-size: calc(var(--size) * 0.95); }
math[display="block"] { margin-top: 0.6em; margin-bottom: 0.6em; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: calc(var(--size) * 0.9); }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.85);
  line-height: 1.3;
  margin: 0.6em 0;
  padding: 2mm;
  background-color: #f2f2f2;
  text-align: left;
}

table { border-collapse: collapse; margin: 0.6em auto; font-size: calc(var(--size) * 0.9); }
th, td { padding: 1pt 5pt; }
th { border-top: 0.8pt solid #000000; border-bottom: 0.5pt solid #000000; }
tr:last-child td { border-bottom: 0.8pt solid #000000; }
img { max-width: 100%; }

/* environments: small caps labels, as in many journals */
.theorem .head, .lemma .head, .corollary .head, .proposition .head, .definition .head { font-variant-caps: small-caps; }
` + root.HELIUM_BLOCKS_CSS,
    // The document that a first visit opens: it says how the page it is on was made. What it claims about the line
    // breaking is umbruch_paginate/src/paragraph.rs in the umbruch repository.
    example: String.raw`---
title: How This Page Was Typeset
author:
  - name: Your Name
    affiliation: Your Institute
abstract: |
  This page was laid out in your browser. Its source is Markdown with TeX math, which becomes HTML and CSS. *Umbruch*, a layout engine written in Rust and compiled to WebAssembly, then breaks it into lines, columns and pages. Edit the text and the page follows.
bibliography: assets/example.bib
---

## Introduction {#sec-intro}

LaTeX sets beautiful pages, but it is hard to turn its source into a good web page. HTML works everywhere, but browsers were not made for print: they normally fill a paragraph line by line, and have neither footnotes nor figures that float to the top of a page.

Umbruch takes HTML and CSS as the format of the document and sets it with the methods of TeX. A document class is then a style sheet: pick the Report template in the **Style** panel, and this article becomes a report without a change to its text.

## From text to page {#sec-pipeline}

::: {.figure #fig-pipeline style="float: top"}
![The steps from Markdown to PDF](assets/example-pipeline.svg)

From the source to the PDF, all in the browser.
:::

As @fig-pipeline shows, the Markdown is turned into HTML, with equations as MathML and citations in a CSL style. **Generated HTML** above the editor shows the result. Umbruch lays it out, and both the preview and the PDF are made from that layout. Your text is not sent to a server.[^requests]

## Breaking lines {#sec-lines}

Umbruch chooses all line breaks of a paragraph together, as TeX does [@knuth1981]. Let $r$ be the ratio by which the spaces of a line have to stretch or shrink to fill it. The *badness* of the line is

$$
b = \min\bigl(100\,|r|^3,\; 10^4\bigr),
$$ {#eq-badness}

and among all possible breaks those with the smallest sum of *demerits* are taken,

$$
D = \sum_{\text{lines}} (10 + b + p)^2 .
$$ {#eq-demerits}

Here $p = 50$ if the line ends with a hyphen and $p = 0$ otherwise; the hyphens come from the patterns of Liang [-@liang1983]. Two hyphens in a row and a tight line next to a loose one cost extra. Because @eq-badness grows so fast, one very loose line costs more than several slightly loose ones, and the lines before it are set differently to avoid it.

::: {.theorem #thm-cost}
If a paragraph has $n$ possible breaks and a line can start at no more than $m$ of them, the best breaks are found in $O(nm)$ steps.
:::

::: proof
The best way to reach a break depends only on the best ways to reach the breaks at which its line can start. Going through the breaks in order visits each such pair once.
:::

Page breaks are also chosen for the whole document at once, so that single lines are not left alone at the top or bottom of a page.

## Writing {#sec-writing}

@tbl-syntax lists what the syntax adds to ordinary Markdown. The **Files** panel holds the figure and the bibliography of this article, and **About** says what does not work yet.

::: {.table #tbl-syntax}
What to write and what it gives.

| Source | Result |
|----|----|
| ${"`$e^{-x^2}$`"} | $e^{-x^2}$ |
| ${"`$$ … $$ {#eq-a}`"} | a numbered equation |
| ${"`@eq-badness`"} | @eq-badness |
| ${"`@sec-lines`"} | @sec-lines |
| ${"`[@knuth1981]`"} | [@knuth1981] |
| ${"`::: theorem`"} | a theorem, as above |
:::

[^requests]: The page itself loads fonts and program libraries from public servers.
`,
    files: {
      "assets/example.bib": String.raw`@article{knuth1981,
  author  = {Knuth, Donald E. and Plass, Michael F.},
  title   = {Breaking paragraphs into lines},
  journal = {Software: Practice and Experience},
  volume  = {11},
  number  = {11},
  pages   = {1119--1184},
  year    = {1981}
}

@phdthesis{liang1983,
  author = {Liang, Franklin Mark},
  title  = {Word Hy-phen-a-tion by Com-put-er},
  school = {Stanford University},
  year   = {1983}
}
`,
      "assets/example-pipeline.svg": PIPELINE_SVG,
    },
  });
})(typeof self !== "undefined" ? self : globalThis);
