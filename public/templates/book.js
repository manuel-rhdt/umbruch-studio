// A book or a thesis: a title page, the abstract, a table of contents, and chapters (the sections of the text, `#` or
// `##`) with running headers, on left and right pages.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  const FENCE = "`".repeat(3);
  const page = root.HELIUM_PAGE_OPTIONS({ top: 28, bottom: 28, left: 30, right: 25 })
    .replace("Left margin", "Inner margin").replace("Right margin", "Outer margin");
  const HEADER = "font-family: var(--font); font-size: 9pt; font-style: italic; color: #444444; vertical-align: bottom; padding-bottom: 5mm;";
  const NUMBER = "font-family: var(--font); font-size: 9pt;";
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "book",
    name: "Book or thesis",
    description: "Chapters on left and right pages, with a title page, a table of contents and running headers.",
    html: String.raw`$-- The title page. $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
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
$if(abstract)$
<section class="front abstract">
<p class="front-title abstract-title"></p>
$abstract$
</section>
$endif$
$-- $toc$ is the table of contents, made from the headings.
$if(toc)$
<nav class="front toc" role="doc-toc">
<p class="front-title toc-title"></p>
$toc$
</nav>
$endif$
<main>
$body$
</main>
`,
    css: String.raw`/* @settings
name: Page
id: page
settings:
${page}  - id: two-sided
    title: Left and right pages
    description: Mirrors the margins and starts every chapter on a right page, for printing on both sides.
    type: class-toggle
    default: true
  - id: contents
    title: Table of contents
    type: class-toggle
    default: true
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
      - { label: TeX Gyre Termes (serif), value: '"TeX Gyre Termes", serif' }
      - { label: TeX Gyre Heros (sans), value: '"TeX Gyre Heros", sans-serif' }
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
    default: 1.35
    min: 1
    max: 2
    step: 0.05
  - id: align
    title: Alignment
    type: variable-select
    default: justify
    options:
      - { label: Left, value: left }
      - { label: Justified, value: justify }
  - id: hyphenate
    title: Hyphenation
    type: class-toggle
    default: true
  - id: indent
    title: Indent paragraphs instead of spacing
    type: class-toggle
    default: true
${root.HELIUM_COLOR_OPTIONS({ text: "#111111", link: "#1a4d8f" })}  - id: paragraph-spacing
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
    title: Number the chapters and sections
    type: class-toggle
    default: true
  - id: chapter-numbers
    title: Number figures and equations by chapter
    type: class-toggle
    default: true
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
    default: 2.4
    min: 1
    max: 4
    step: 0.05
  - id: accent
    title: Accent color
    type: variable-color
    default: '#222222'
*/

/* The pages: "cover" for the title, "front" for the abstract and the contents (i, ii, ...), and "book" for the text,
   whose first page is page 1. Those of a document with left and right pages have mirrored margins, the number on the
   outer side, the chapter in the header of a left page and the section on a right one. No header is on the page that
   a chapter begins on: \`first-except\` and \`start\` leave it empty there. */
@page {
  size: var(--page-size);
  margin: var(--margin-top) var(--margin-right) var(--margin-bottom) var(--margin-left);
}
@page front-left-right:left, book-left-right:left { margin-left: var(--margin-right); margin-right: var(--margin-left); }

@page front { @bottom-center { content: counter(page, lower-roman); ${NUMBER} } }
@page front-left-right:left { @bottom-left { content: counter(page, lower-roman); ${NUMBER} } }
@page front-left-right:right { @bottom-right { content: counter(page, lower-roman); ${NUMBER} } }

@page book {
  @top-left { content: string(chapter, first-except); ${HEADER} }
  @bottom-center { content: counter(page); ${NUMBER} }
}
@page book-left-right:left {
  @top-left { content: string(chapter, first-except); ${HEADER} }
  @bottom-left { content: counter(page); ${NUMBER} }
}
@page book-left-right:right {
  @top-right { content: string(section, start); ${HEADER} }
  @bottom-right { content: counter(page); ${NUMBER} }
}
@page :nth(1 of book) { counter-reset: page; }
@page :nth(1 of book-left-right) { counter-reset: page; }
@page :blank {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-left { content: none; }
  @bottom-center { content: none; }
  @bottom-right { content: none; }
}

header { page: cover; break-after: page; }
.front { page: front; break-after: page; }
main { page: book; break-before: page; }
main h2 { break-before: page; }
body.two-sided header { break-after: recto; }
body.two-sided .front { page: front-left-right; }
body.two-sided main { page: book-left-right; break-before: recto; }
body.two-sided main h2 { break-before: recto; }

main h2 { string-set: chapter content(text), section ""; }
main h3 { string-set: section content(text); }
body.numbered main h2:not(.unnumbered) { string-set: chapter var(--section) "  " content(text), section ""; }
body.numbered main h3:not(.unnumbered) { string-set: section var(--section) "." counter(subsection) "  " content(text); }
body.numbered main section.bibliography h2 { string-set: chapter content(text), section ""; }

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: var(--text-color);
}

header { padding-top: 45mm; text-align: center; }
header .title, header p { text-align: center; }
header .title { margin: 0; font-size: calc(var(--size) * var(--title-size)); line-height: 1.15; }
header .subtitle { margin: 6mm 0 0 0; font-size: calc(var(--size) * 1.4); }
header .authors { margin: 30mm 0 0 0; font-size: calc(var(--size) * 1.25); }
header .affiliation, header .email { font-size: var(--size); color: #444444; }
header .date { margin: 12mm 0 0 0; }

/* the abstract and the contents */
.front-title { margin: 0 0 8mm 0; font-family: var(--heading-font); font-size: calc(var(--size) * 1.7); font-weight: bold; line-height: 1.2; color: var(--accent); text-align: left; }
.abstract-title::before { content: var(--word-abstract); }
body:not(.contents) .toc { display: none; }
.toc-2 { margin-top: 0.9em; }
.toc-2 > .toc-entry { font-weight: bold; }
.toc-3 { margin-left: 1.6em; }
.toc-4 { display: none; }

h1, h2, h3, h4 {
  font-family: var(--heading-font);
  font-weight: bold;
  line-height: 1.2;
  text-align: left;
  color: var(--accent);
}
main h1 { font-size: calc(var(--size) * var(--title-size)); margin: 0 0 1em 0; }
main h2 { padding-top: 22mm; margin: 0 0 12mm 0; font-size: calc(var(--size) * 2); }
h3 { font-size: calc(var(--size) * 1.3); margin: 1.4em 0 0.6em 0; }
h4 { font-size: calc(var(--size) * 1.1); margin: 1.2em 0 0.5em 0; }
body.numbered main h2:not(.unnumbered)::before {
  display: block;
  margin-bottom: 4mm;
  content: var(--chapter-word) " " var(--section);
  font-size: calc(var(--size) * 1.3);
  font-weight: normal;
}
body.numbered main h3:not(.unnumbered)::before { content: var(--section) "." counter(subsection) "  "; }
body.numbered main h4:not(.unnumbered)::before { content: var(--section) "." counter(subsection) "." counter(subsubsection) "  "; }
/* a reference to a chapter */
body { --chapter-word: var(--word-chapter); }
section.appendix, a.xref-appendix { --chapter-word: var(--word-appendix); }
a.xref-sec.xref-level-2::after { content: var(--chapter-word) " " open-quote target-text(attr(href)) close-quote; }
body.numbered a.xref-sec.xref-level-2:not(.xref-unnumbered)::after { content: var(--chapter-word) " " var(--target-section); }

p { margin: 0 0 var(--paragraph-spacing) 0; text-align: var(--align); }
li { text-align: var(--align); }
body.indent main p, body.indent .abstract p:not(.front-title) { margin-bottom: 0; }
body.indent main p + p, body.indent .abstract p:not(.front-title) + p { text-indent: 1.4em; }
body.hyphenate main, body.hyphenate .abstract { hyphens: auto; }
ul, ol { margin: 0.6em 0; padding-left: 1.6em; }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: var(--link-color); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
blockquote { margin: 0.8em 1.5em; }
math[display="block"] { margin-top: 0.7em; margin-bottom: 0.7em; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: 0.9em; }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.85);
  line-height: 1.3;
  margin: 0.8em 0;
  padding: 2.5mm;
  background-color: #f3f4f6;
  text-align: left;
}

table { border-collapse: collapse; margin: 0.8em auto; font-size: calc(var(--size) * 0.95); }
th { text-align: left; border-top: 0.8pt solid #000000; border-bottom: 0.5pt solid #000000; padding: 1.5pt 8pt; }
td { padding: 1.5pt 8pt; }
tr:last-child td { border-bottom: 0.8pt solid #000000; }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
title: Random Walks and Diffusion
subtitle: Lecture notes
author:
  name: Your Name
  affiliation: Your Institute
date: November 2026
abstract: |
  A particle that jumps left or right at random spreads out with the square root of time. These notes derive this from the steps of the walk and then from the diffusion equation, and show that both agree.
---

## Preface {.unnumbered}

Every heading of the top level begins a chapter. This one has the class *unnumbered*, so it has no number. The table of contents, the running headers and the numbers of the pages are made from the text.

For a file that is read on a screen, switch off *Left and right pages* in the **Style** panel: the empty pages go away, and the margins are the same on every page.

## The random walk {#sec-walk}

### The model

A particle starts at $x = 0$. In every step of duration $\tau$ it jumps by $+a$ or $-a$, with probability $\tfrac12$ each and independent of all steps before.

### Mean and variance {#sec-variance}

::: {.theorem #thm-variance}
After $N$ steps, $\langle x \rangle = 0$ and $\langle x^2 \rangle = N a^2$.
:::

::: proof
The position is the sum of the steps, $x = \sum_i s_i$ with $s_i = \pm a$. The mean of each step is zero. As the steps are independent, $\langle s_i s_j \rangle = 0$ for $i \neq j$, so that only the $N$ terms $\langle s_i^2 \rangle = a^2$ remain.
:::

The width of the distribution thus grows as

$$
\sqrt{\langle x^2 \rangle} = a \sqrt{N},
$$ {#eq-width}

and not as $N$. A walk can be simulated in a few lines:

${FENCE}python
import random

def walk(steps, a=1):
    return sum(random.choice((-a, a)) for _ in range(steps))

squares = [walk(100) ** 2 for _ in range(10_000)]
print(sum(squares) / len(squares))  # close to 100
${FENCE}

## Diffusion {#sec-diffusion}

### From the walk to an equation

Let $P(x, t)$ be the probability to find the particle of @sec-walk at $x$. It came from the left or from the right:

$$
P(x, t + \tau) = \tfrac12 P(x - a, t) + \tfrac12 P(x + a, t).
$$ {#eq-master}

Expand @eq-master to first order in $\tau$ and to second order in $a$. The result is the diffusion equation

$$
\frac{\partial P}{\partial t} = D\, \frac{\partial^2 P}{\partial x^2}, \qquad D = \frac{a^2}{2\tau}.
$$ {#eq-diffusion}

### Its solution

For a particle that starts at the origin, @eq-diffusion is solved by

$$
P(x, t) = \frac{1}{\sqrt{4\pi D t}}\, \exp\!\left( -\frac{x^2}{4 D t} \right).
$$ {#eq-solution}

Its variance is $2Dt = a^2 t / \tau$, as @sec-gauss shows. With $N = t / \tau$ steps this is $N a^2$, in agreement with @thm-variance.

## The variance of a Gaussian {#sec-gauss .appendix}

A chapter with the class *appendix* has a letter. For $\alpha > 0$,

$$
\int_{-\infty}^{\infty} e^{-\alpha x^2}\, dx = \sqrt{\frac{\pi}{\alpha}}.
$$ {#eq-gauss}

The derivative of @eq-gauss with respect to $\alpha$ is

$$
\int_{-\infty}^{\infty} x^2 e^{-\alpha x^2}\, dx = \frac{1}{2\alpha} \sqrt{\frac{\pi}{\alpha}},
$$

so that $\langle x^2 \rangle = 1 / (2\alpha)$. In @eq-solution, $\alpha = 1 / (4Dt)$, and therefore $\langle x^2 \rangle = 2Dt$.
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
