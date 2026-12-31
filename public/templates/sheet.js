// A problem sheet: the course, the title and the due date from the front matter, exercises with a number of their own
// and points, and solutions that an option shows or hides.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  const FENCE = "`".repeat(3);
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "sheet",
    name: "Problem sheet",
    description: "Numbered exercises with points, and solutions that one option shows or hides.",
    html: String.raw`$-- The head of the sheet. $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
$if(title)$
<header>
$if(course)$
<p class="course">$course$</p>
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
<h1 class="title">$title$</h1>
$if(subtitle)$
<p class="subtitle">$subtitle$</p>
$endif$
$if(date)$
<p class="date">$date$</p>
$endif$
$if(due)$
<p class="due">$due$</p>
$endif$
</header>
$endif$
<main>
$body$
</main>
`,
    css: String.raw`/* @settings
name: Exercises
id: exercises
settings:
  - id: solutions
    title: Show the solutions
    description: A PDF without the solutions does not contain them, but an exported project or HTML file does.
    type: class-toggle
    default: false
  - id: own-pages
    title: Each exercise on a new page
    type: class-toggle
    default: false
  - id: exercise-spacing
    title: Space between exercises
    type: variable-number
    default: 7
    min: 0
    max: 150
    format: mm
*/

/* @settings
name: Page
id: page
settings:
${root.HELIUM_PAGE_OPTIONS({ top: 20, bottom: 20, left: 25, right: 25, numbers: "center" })}*/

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
${root.HELIUM_COLOR_OPTIONS({ text: "#111111", link: "#1a4d8f" })}  - id: paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 0.6
    min: 0
    max: 2
    step: 0.05
    format: em
  - id: accent
    title: Accent color
    type: variable-color
    default: '#333333'
*/

@page {
  size: var(--page-size);
  margin: var(--margin-top) var(--margin-right) var(--margin-bottom) var(--margin-left);
}
${root.HELIUM_PAGE_NUMBERS_CSS("font-family: var(--font); font-size: 9pt;")}

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: var(--text-color);
}

/* the head: the course and the authors on one line, the title below, then the dates */
header { margin-bottom: 8mm; padding-bottom: 3mm; border-bottom: 0.8pt solid var(--accent); }
header p { text-align: left; }
header .course { float: left; margin: 0; font-weight: bold; }
header .authors { margin: 0; text-align: right; }
header .author { margin: 0 0 0 6mm; }
header .affiliation, header .email { color: #555555; }
header .title { clear: both; margin: 0; padding-top: 6mm; font-size: calc(var(--size) * 1.8); line-height: 1.15; text-align: center; color: var(--accent); }
header .subtitle { margin: 1.5mm 0 0 0; font-size: calc(var(--size) * 1.15); text-align: center; }
header .date { float: left; margin: 5mm 0 0 0; }
header .date:last-child { float: none; }
header .due { margin: 5mm 0 0 0; text-align: right; }
header .due::before { content: var(--word-due) ": "; font-weight: bold; }

/* the exercises have their own counter, not the one of the theorems, and the label is a line of its own */
.exercise { counter-increment: exercise; margin: 0 0 var(--exercise-spacing) 0; }
.exercise > :first-child > .head { display: block; margin-bottom: 0.3em; font-size: calc(var(--size) * 1.1); color: var(--accent); break-after: avoid; }
.exercise > :first-child > .head::before { content: var(--word-exercise) " " counter(exercise); }
.exercise > :first-child > .head[title]::before { content: var(--word-exercise) " " counter(exercise) ". " attr(title); }
a.xref-exr::after { content: var(--word-exercise) " " target-counter(attr(href), exercise); }
.exercise[points]::before { float: right; content: attr(points) " " var(--word-points); }
.exercise[points="1"]::before { content: attr(points) " " var(--word-point); }
body.own-pages .exercise { break-before: page; }
body.own-pages .exercise:first-child { break-before: auto; }

/* the solution belongs to the exercise before it */
.solution { margin: 0 0 var(--exercise-spacing) 0; padding: 0 0 0 4mm; border-left: 2pt solid var(--accent); }
body.solutions .exercise:has(+ .solution) { margin-bottom: 3mm; }
body:not(.solutions) .solution { display: none; }

/* the parts of an exercise and of its solution: (a), (b), ... and in them (i), (ii), ... */
@counter-style parts { system: extends lower-alpha; prefix: "("; suffix: ") "; }
@counter-style subparts { system: extends lower-roman; prefix: "("; suffix: ") "; }
:is(.exercise, .solution) ol { list-style-type: parts; }
:is(.exercise, .solution) ol ol { list-style-type: subparts; }

h2, h3, h4 { font-weight: bold; text-align: left; line-height: 1.2; color: var(--accent); }
h2 { font-size: calc(var(--size) * 1.3); margin: 1em 0 0.5em 0; }
h3 { font-size: calc(var(--size) * 1.1); margin: 1em 0 0.4em 0; }
h4 { font-size: var(--size); margin: 0.8em 0 0.3em 0; }

p { margin: 0 0 var(--paragraph-spacing) 0; text-align: var(--align); }
li { margin-bottom: 0.3em; text-align: var(--align); }
body.hyphenate main { hyphens: auto; }
ul, ol { margin: 0 0 var(--paragraph-spacing) 0; padding-left: 2em; }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: var(--link-color); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
blockquote { margin: 0 0 var(--paragraph-spacing) 0; padding-left: 4mm; border-left: 1.5pt solid #cccccc; color: #444444; }
math[display="block"] { margin-top: 0.6em; margin-bottom: 0.6em; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: 0.9em; }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.85);
  line-height: 1.3;
  margin: 0 0 0.8em 0;
  padding: 2.5mm;
  background-color: #f3f4f6;
  text-align: left;
}

table { border-collapse: collapse; margin: 0.4em 0 0.8em 0; font-size: calc(var(--size) * 0.95); }
th { text-align: left; border-bottom: 0.8pt solid #333333; padding: 1.5pt 8pt; }
td { padding: 1.5pt 8pt; border-bottom: 0.4pt solid #cccccc; }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
title: Problem Sheet 3
subtitle: Damped Oscillations
course: Classical Mechanics
author: Your Name
date: 28 November 2026
due: 5 December 2026, before the lecture
---

The solutions are in this document, too: switch on *Show the solutions* in the **Style** panel.

::: {.exercise #exr-damped title="The damped oscillator" points=4}
The displacement $x(t)$ of a damped oscillator obeys

$$
\ddot x + 2\gamma \dot x + \omega_0^2 x = 0, \qquad \gamma, \omega_0 > 0.
$$ {#eq-motion}

1. Show that $x(t) = e^{\lambda t}$ solves @eq-motion exactly if $\lambda = -\gamma \pm \sqrt{\gamma^2 - \omega_0^2}$.
2. Let $\gamma < \omega_0$. Find the solution with $x(0) = x_0$ and $\dot x(0) = 0$.
:::

::: solution
1. With $x = e^{\lambda t}$, @eq-motion becomes $(\lambda^2 + 2\gamma\lambda + \omega_0^2)\, e^{\lambda t} = 0$. The exponential is never zero, so the bracket is, and its roots are the given $\lambda$.
2. With $\omega = \sqrt{\omega_0^2 - \gamma^2}$ the real solutions are $e^{-\gamma t}(A \cos \omega t + B \sin \omega t)$. The initial conditions give $A = x_0$ and $B = x_0 \gamma / \omega$, thus
   $$
   x(t) = x_0\, e^{-\gamma t} \left( \cos \omega t + \frac{\gamma}{\omega} \sin \omega t \right).
   $$
:::

::: {.exercise title="Loss of energy" points=2}
Let $\gamma \ll \omega_0$ in @exr-damped. Which fraction of its energy does the oscillator lose in one period, to first order in $\gamma / \omega_0$?
:::

::: solution
The energy goes with the square of the amplitude, so it falls as $e^{-2\gamma t}$. In a period $T \approx 2\pi / \omega_0$ the fraction $1 - e^{-2\gamma T} \approx 4\pi\gamma / \omega_0$ is lost.
:::

::: {.exercise title="Numerical solution" points=4}
Complete the program, which solves @eq-motion step by step, and compare the result at $t = 10$ with that of @exr-damped.

${FENCE}python
gamma, omega0 = 0.1, 1.0
x, v, dt = 1.0, 0.0, 0.001
for step in range(10_000):
    v += ...
    x += v * dt
${FENCE}
:::

::: solution
The missing term is the acceleration times the time step, ${"`(-2 * gamma * v - omega0**2 * x) * dt`"}. The result agrees with the exact $x(10) \approx -0.337$ up to an error of the order of the time step.
:::
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
