// Slides for a talk: a title slide made from the front matter, then a slide for every section (`#` or `##`, see
// sectionLevels in markdown.js). The pages are as small as those of LaTeX's beamer, so the font sizes are the ones
// of a text and the slides fill the screen when they are shown.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  const FENCE = "`".repeat(3);
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "slides",
    name: "Slides",
    description: "A talk with a title slide and a slide for every section, in 16:9 or 4:3.",
    html: String.raw`$-- The title slide. $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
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
</header>
$endif$
<main>
$body$
</main>
`,
    css: String.raw`/* @settings
name: Slides
id: slides
settings:
  - id: slide-format
    title: Format
    type: variable-select
    default: 160mm 90mm
    options:
      - { label: Wide (16:9), value: 160mm 90mm }
      - { label: Standard (4:3), value: 128mm 96mm }
${root.HELIUM_PAGE_NUMBERS_OPTION("right")}  - id: accent
    title: Accent color
    type: variable-color
    default: '#1f4e79'
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Heros", sans-serif'
    options:
      - { label: TeX Gyre Heros (sans), value: '"TeX Gyre Heros", sans-serif' }
      - { label: TeX Gyre Termes (serif), value: '"TeX Gyre Termes", serif' }
      - { label: TeX Gyre Cursor (mono), value: '"TeX Gyre Cursor", monospace' }
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 8
    max: 14
    step: 0.5
    format: pt
  - id: line-height
    title: Line height
    type: variable-number
    default: 1.3
    min: 1
    max: 2
    step: 0.05
  - id: align
    title: Alignment
    type: variable-select
    default: left
    options:
      - { label: Left, value: left }
      - { label: Justified, value: justify }
${root.HELIUM_COLOR_OPTIONS({ text: "#1a1a1a" })}  - id: paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 0.6
    min: 0
    max: 2
    step: 0.05
    format: em
*/

/* @settings
name: Headings
id: headings
settings:
  - id: numbered
    title: Number the slides' titles
    type: class-toggle
    default: false
  - id: heading-font
    title: Font
    type: variable-select
    fonts: true
    default: var(--font)
    options:
      - { label: Same as the text, value: var(--font) }
      - { label: TeX Gyre Termes (serif), value: '"TeX Gyre Termes", serif' }
      - { label: TeX Gyre Heros (sans), value: '"TeX Gyre Heros", sans-serif' }
  - id: title-size
    title: Title size
    type: variable-number
    default: 2
    min: 1
    max: 4
    step: 0.05
  - id: section-size
    title: Size of the slides' titles
    type: variable-number
    default: 1.4
    min: 0.8
    max: 3
    step: 0.05
*/

@page { size: var(--slide-format); margin: 8mm 10mm 9mm 10mm; }
${root.HELIUM_PAGE_NUMBERS_CSS("font-family: var(--font); font-size: 7pt; color: #777777;")}
@page cover { margin: 8mm 14mm; }

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  text-align: var(--align);
  color: var(--text-color);
}

/* the title slide */
header {
  page: cover;
  break-after: page;
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 72mm;
  text-align: left;
}
header .title {
  margin: 0;
  padding-bottom: 3mm;
  border-bottom: 1.5pt solid var(--accent);
  font-size: calc(var(--size) * var(--title-size));
}
header .subtitle { margin: 3mm 0 0 0; font-size: calc(var(--size) * 1.2); color: #444444; }
header .authors { margin: 7mm 0 0 0; }
header .author { margin: 0 8mm 0 0; }
header .affiliation, header .email { font-size: calc(var(--size) * 0.8); color: #666666; }
header .date { margin: 3mm 0 0 0; font-size: calc(var(--size) * 0.8); color: #666666; }

/* a slide begins with every section, and at a line --- for one without a title */
main h2 { break-before: page; }
main hr { break-before: page; margin: 0; border: none; height: 0; }
/* ## Part two {.section}: a slide with nothing but this title */
main h2.section { page: cover; break-after: page; padding-top: 27mm; font-size: calc(var(--size) * var(--title-size)); }

h1, h2, h3, h4 {
  font-family: var(--heading-font);
  font-weight: bold;
  line-height: 1.15;
  text-align: left;
  color: var(--accent);
}
main h1 { margin: 0 0 4mm 0; font-size: calc(var(--size) * var(--title-size)); }
h2 { margin: 0 0 4mm 0; font-size: calc(var(--size) * var(--section-size)); }
h3 { margin: 0.8em 0 0.3em 0; font-size: calc(var(--size) * 1.05); }
h4 { margin: 0.6em 0 0.2em 0; font-size: var(--size); }
body.numbered main h2:not(.unnumbered)::before { content: var(--section) "  "; }
body.numbered main h3:not(.unnumbered)::before { content: var(--section) "." counter(subsection) "  "; }
body.numbered main h4:not(.unnumbered)::before { content: var(--section) "." counter(subsection) "." counter(subsubsection) "  "; }

p { margin: 0 0 var(--paragraph-spacing) 0; }
ul, ol { margin: 0 0 var(--paragraph-spacing) 0; padding-left: 1.3em; }
li { margin-bottom: 0.3em; }
li > ul, li > ol { margin: 0.3em 0 0 0; }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: var(--link-color, var(--accent)); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
blockquote { margin: 0 0 var(--paragraph-spacing) 0; padding-left: 4mm; border-left: 1.5pt solid #cccccc; color: #444444; }
math[display="block"] { margin-top: 0.6em; margin-bottom: 0.6em; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: 0.9em; }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.75);
  line-height: 1.3;
  margin: 0 0 0.8em 0;
  padding: 2mm;
  background-color: #f3f4f6;
  text-align: left;
}

table { border-collapse: collapse; margin: 0 0 0.8em 0; font-size: calc(var(--size) * 0.9); }
th { text-align: left; border-bottom: 0.8pt solid var(--accent); padding: 1.5pt 8pt; }
td { padding: 1.5pt 8pt; border-bottom: 0.4pt solid #cccccc; }
/* a picture leaves room for the title and the caption */
img { max-height: 52mm; }
.footnote { font-size: calc(var(--size) * 0.7); }
.bibliography { font-size: calc(var(--size) * 0.8); }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
title: The Gaussian Integral
subtitle: How to solve it with a second dimension
author:
  name: Your Name
  affiliation: Your Institute
date: 28 November 2026
---

## The problem

The function $e^{-x^2}$ has no elementary antiderivative, but its integral over the real line is known:

$$
I = \int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$ {#eq-gauss}

- It normalises the normal distribution.
- It is the base case of the path integrals of physics.

## The trick

Square it, and read the product as an integral over the plane:

$$
I^2 = \int_{\mathbb{R}^2} e^{-(x^2 + y^2)}\,dx\,dy
    = \int_0^{2\pi}\!\!\int_0^{\infty} e^{-r^2}\, r\,dr\,d\varphi = \pi
$$

In polar coordinates the factor $r$ makes the inner integral elementary: it is $\tfrac12$.

::: {.theorem title="Scaling"}
For every $a > 0$ we have $\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\pi / a}$.
:::

## A numerical check

:::: columns
::: column
The trapezoidal rule on $[-5, 5]$ converges very fast, since all derivatives of the integrand are tiny at both ends.

| Points | Error |
|-------:|------:|
| 10     | 2 · 10⁻⁴ |
| 20     | 7 · 10⁻¹² |
:::
::: column
${FENCE}python
from math import exp, pi, sqrt

def integral(n, a=-5, b=5):
    h = (b - a) / n
    f = lambda x: exp(-x * x)
    s = (f(a) + f(b)) / 2
    for i in range(1, n):
        s += f(a + i * h)
    return h * s

print(integral(20) - sqrt(pi))
${FENCE}
:::
::::

## How these slides are written

- Every heading of the top level starts a slide, and a line with three dashes starts one without a title.
- The class *section* makes a slide of a heading alone, to divide the talk.
- Blocks with the class *column*, inside of one with the class *columns*, stand side by side.
- What does not fit goes on to the next page.

Choose another template in the **Style** panel, and the talk becomes a handout.
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
