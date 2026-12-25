// A report: a title page made from the front matter (title, subtitle, author, date and the abstract as a
// summary), numbered sections, a running header and page numbers.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "report",
    name: "Report",
    description: "A longer text with a title page, numbered sections and a running header.",
    html: String.raw`$-- The title block. $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
$if(title)$
<header>
<h1 class="title">$title$</h1>
$if(subtitle)$
<p class="subtitle">$subtitle$</p>
$endif$
$if(author)$
<div class="authors">
$for(author)$
<span class="author">
<span class="name">$author.name$</span>
$if(author.affiliation)$
<span class="affiliation">$author.affiliation$</span>
$endif$
$if(author.email)$
<span class="email">$author.email$</span>
$endif$
</span>
$endfor$
</div>
$endif$
$if(date)$
<p class="date">$date$</p>
$endif$
$if(abstract)$
<div class="abstract">
<div class="abstract-title"></div>
$abstract$
</div>
$endif$
</header>
$endif$
<main>
$body$
</main>
`,
    css: String.raw`/* @settings
name: Title page
id: title
settings:
  - id: title-page
    title: Title page of its own
    type: class-toggle
    default: true
  - id: running-header
    title: Running header
    type: variable-text
    quotes: true
    default: ""
  - id: report-title-size
    title: Title size
    type: variable-number
    default: 2.3
    min: 1.5
    max: 3.5
    step: 0.1
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Body font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Termes", serif'
    options:
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
  - id: heading-font
    title: Heading font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Heros", sans-serif'
    options:
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 9
    max: 14
    step: 0.5
    format: pt
  - id: line-height
    title: Line height
    type: variable-number
    default: 1.4
    min: 1
    max: 2
    step: 0.05
  - id: align
    title: Alignment
    type: variable-select
    default: justify
    options:
      - label: Left
        value: left
      - label: Justified
        value: justify
  - id: accent
    title: Accent color
    type: variable-color
    default: '#333333'
  - id: report-paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 0.7
    min: 0
    max: 2
    step: 0.1
    format: em
  - id: report-hyphenate
    title: Automatic hyphenation
    type: class-toggle
    default: true
*/

/* @settings
name: Sections
id: sections
settings:
  - id: numbered
    title: Number the sections
    type: class-toggle
    default: true
  - id: chapters
    title: Each section on a new page
    type: class-toggle
    default: false
  - id: report-page-size
    title: Page size
    type: variable-select
    default: A4
    options:
      - { label: A4, value: A4 }
      - { label: US Letter, value: letter }
  - id: report-page-number
    title: Page numbers
    type: variable-select
    default: counter(page)
    options:
      - { label: Bottom right, value: counter(page) }
      - { label: None, value: none }
  - id: report-margin-top
    title: Top margin
    type: variable-number
    default: 25
    min: 15
    max: 45
    format: mm
  - id: report-margin-bottom
    title: Bottom margin
    type: variable-number
    default: 25
    min: 15
    max: 45
    format: mm
  - id: margin-inner
    title: Left margin
    type: variable-number
    default: 28
    min: 15
    max: 45
    format: mm
  - id: margin-outer
    title: Right margin
    type: variable-number
    default: 22
    min: 15
    max: 45
    format: mm
*/

@page {
  size: var(--report-page-size);
  margin: var(--report-margin-top) var(--margin-outer) var(--report-margin-bottom) var(--margin-inner);
  @top-right {
    content: var(--running-header);
    font-family: var(--heading-font);
    font-size: 8.5pt;
    color: #666666;
    vertical-align: bottom;
    padding-bottom: 3mm;
  }
  @bottom-right {
    content: var(--report-page-number);
    font-family: var(--heading-font);
    font-size: 8.5pt;
    color: #666666;
  }
}

/* the title page: no header or number, and the page after it is page 1 */
body.title-page header { page: cover; break-after: page; padding-top: 70mm; }
@page cover {
  counter-increment: page 0;
  @top-right { content: none; }
  @bottom-right { content: none; }
}

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: #1a1a1a;
}

header { margin-bottom: 12mm; font-family: var(--heading-font); }
header .title {
  margin: 0 0 4mm 0;
  padding-bottom: 4mm;
  border-bottom: 1.5pt solid var(--accent);
  font-size: calc(var(--size) * var(--report-title-size));
  line-height: 1.1;
  font-weight: bold;
  color: var(--accent);
}
header .subtitle { margin: 0 0 8mm 0; font-size: calc(var(--size) * 1.35); color: #222222; text-align: left; }
header .authors { display: flex; flex-direction: column; margin: 0 0 1.5mm 0; font-size: calc(var(--size) * 1.1); color: #444444; }
header .author { display: block; margin: 0; }
header .affiliation, header .email { font-size: var(--size); color: #666666; }
header .date { margin: 0 0 1.5mm 0; font-size: calc(var(--size) * 1.1); color: #444444; text-align: left; }
header .abstract {
  margin: 14mm 0 0 0;
  padding: 4mm 5mm;
  border-left: 2pt solid var(--accent);
  background-color: #f3f3f2;
  font-family: var(--font);
}
header .abstract-title { float: none; margin-right: 0; font-family: var(--heading-font); font-weight: bold; color: var(--accent); margin-bottom: 1.5mm; }
header .abstract-title::before { content: var(--word-summary); }
header .abstract p { margin: 0 0 0.5em 0; text-align: var(--align); }

p { margin: 0 0 var(--report-paragraph-spacing) 0; text-align: var(--align); }
body.report-hyphenate p { hyphens: auto; }
li { text-align: var(--align); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: var(--accent); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }

/* headings */
body.numbered main h2::before { content: counter(section) "  "; }
body.numbered main h3::before { content: counter(section) "." counter(subsection) "  "; }
body.numbered main h4::before { content: counter(section) "." counter(subsection) "." counter(subsubsection) "  "; }
body.chapters main h2 { break-before: page; }
body.chapters main > h2:first-child { break-before: auto; }

h1, h2, h3, h4 {
  font-family: var(--heading-font);
  font-weight: bold;
  color: var(--accent);
  text-align: left;
  line-height: 1.2;
  break-after: avoid;
}
main h1 { font-size: calc(var(--size) * 1.8); margin: 1.2em 0 0.5em 0; }
h2 { font-size: calc(var(--size) * 1.45); margin: 1.4em 0 0.5em 0; }
h3 { font-size: calc(var(--size) * 1.15); margin: 1.1em 0 0.4em 0; }
h4 { font-size: var(--size); margin: 1em 0 0.3em 0; color: #333333; }

ul, ol { margin: 0 0 0.7em 0; padding-left: 1.5em; }
blockquote {
  margin: 0 0 0.7em 0;
  padding: 1mm 0 1mm 4mm;
  border-left: 2pt solid #cccccc;
  color: #444444;
}
math[display="block"] { margin-top: 0.6em; margin-bottom: 0.6em; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: calc(var(--size) * 0.9); }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.85);
  line-height: 1.3;
  margin: 0 0 0.8em 0;
  padding: 3mm;
  background-color: #f3f3f2;
  border-left: 2pt solid var(--accent);
  text-align: left;
}

table { border-collapse: collapse; margin: 0.4em 0 1em 0; font-size: calc(var(--size) * 0.92); }
th { font-family: var(--heading-font); text-align: left; color: #ffffff; background-color: var(--accent); padding: 2pt 8pt; }
td { padding: 2pt 8pt; border-bottom: 0.5pt solid #cccccc; }
img { max-width: 100%; }
hr { border: none; border-top: 0.5pt solid #cccccc; margin: 1em 0; }
` + (root.HELIUM_BLOCKS_CSS ?? ""),
    example: String.raw`---
title: Project Gauss
subtitle: Status report for the third quarter
author: Ada Example
date: 28 November 2026
abstract: |
  The project computed the integrals it set out to compute, two weeks ahead of plan. This report
  collects the results (@tbl-milestones), the open questions and the plan for the next quarter.
  The fields at the top form the title page; switch it off, number the sections or start each one on
  a new page in the **Style** panel.
---

## Background

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics. Its value is famously

$$\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.$$ {#eq-gauss}

## Results

### Milestones

::: {.table #tbl-milestones}
Milestones of the quarter, planned and reached.

| Milestone | Planned | Reached |
|---|---|---|
| One-dimensional case | July | July |
| Linear term in the exponent | August | August |
| Many dimensions | October | September |
:::

### The multivariate case

For a symmetric positive definite matrix $A$, the integral factorises in the eigenbasis of $A$:

$$\int_{\mathbb{R}^n} e^{-x^\top A x}\,d^n x = \frac{\pi^{n/2}}{\sqrt{\det A}}.$$

This reduces to @eq-gauss for $n = 1$ and $A = 1$.[^check] The numerical check used the following function:

[^check]: The check compared against adaptive quadrature to a relative error of $10^{-12}$.

${"`".repeat(3)}python
def gaussian(x, a=1.0):
    return math.exp(-a * x ** 2)
${"`".repeat(3)}

## Next quarter {#sec-next}

::: note
The milestones in @tbl-milestones are on track; the items below replace the original plan.
:::

- Extend the results to complex $A$ with positive definite real part.
- Write up the surface area of the unit sphere, $|S^{n-1}| = 2\pi^{n/2}/\Gamma(n/2)$.
- Review the code with the numerics group.
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
