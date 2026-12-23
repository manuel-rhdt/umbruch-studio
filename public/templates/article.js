// A scientific article in two columns: the title, the authors and the abstract (from the front matter)
// span the page at the top, the text below is set in columns.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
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
    example: String.raw`---
title: On the Gaussian Integral and Its Generalisations
author:
  - name: Ada Example
    affiliation: University of Examples
  - name: Bert Sample
    affiliation: Institute of Samples
abstract: |
  We revisit the Gaussian integral and its multivariate form. The front matter (title, authors,
  abstract) spans the page; the rest of the article is set in columns. Change the number of
  columns, the fonts and the numbering of the sections in the **Style** panel.
---

## Introduction {#sec-intro}

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics.[^laplace] Its value is famously

$$\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.$$ {#eq-gauss}

It appears as the normalisation of the normal distribution, in the heat kernel and in the path
integral of the free particle. In this note we collect a few of its generalisations.

## Results {#sec-results}

### One dimension

::: {.lemma #lem-scaling}
For every $a > 0$,
$$\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\frac{\pi}{a}}.$$ {#eq-scaled}
:::

::: proof
Substitute $y = \sqrt{a}\,x$ in @eq-gauss.
:::

Completing the square extends @lem-scaling to a linear term in the exponent, and differentiating
@eq-scaled with respect to $a$ yields all even moments of the Gaussian.

### Many dimensions {#sec-many}

::: {.theorem #thm-multi title="Multivariate Gaussian"}
For a symmetric positive definite matrix $A \in \mathbb{R}^{n\times n}$,
$$\int_{\mathbb{R}^n} e^{-x^\top A x}\,d^n x = \frac{\pi^{n/2}}{\sqrt{\det A}}.$$
:::

::: proof
Diagonalise $A$ and apply @lem-scaling to each eigenvalue.
:::

## Discussion

The proof of @eq-gauss squares the integral and switches to polar coordinates. The same idea in $n$
dimensions gives the surface area of the unit sphere, listed in @tbl-spheres.

::: {.table #tbl-spheres}
Surface area of the unit sphere $S^{n-1}$.

| $n$ | $\lvert S^{n-1}\rvert$ |
|----|----|
| 2 | $2\pi$ |
| 3 | $4\pi$ |
| 4 | $2\pi^2$ |
:::

## Conclusion

Gaussian integrals are the rare integrals that can be done in closed form in any number of
dimensions (@thm-multi, @sec-many), which is why so much of physics is built on them.

[^laplace]: Laplace computed it first, in 1774; it is named after Gauss.
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
