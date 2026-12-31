// Hardly a design: the page, the font, and what all templates share (blocks.js). For a document whose look is in its
// own CSS. The example is one that none of the other templates could be.
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "blank",
    name: "Blank",
    description: "Hardly a design, for a document that gets its look from your own CSS.",
    html: root.HELIUM_TITLE_BLOCK_HTML,
    css: String.raw`/* @settings
name: Page
id: page
settings:
${root.HELIUM_PAGE_OPTIONS({ top: 20, bottom: 20, left: 20, right: 20 })}*/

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
${root.HELIUM_COLOR_OPTIONS({ text: "#000000" })}*/

@page {
  size: var(--page-size);
  margin: var(--margin-top) var(--margin-right) var(--margin-bottom) var(--margin-left);
}
body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: var(--text-color);
}
a { color: var(--link-color, inherit); }
a.xref, sup.footnote-ref a { color: inherit; }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
title: Pancakes
subtitle: For four people, in half an hour
---

::: ingredients
## You need

- 250 g flour
- 2 eggs
- 500 ml milk
- a pinch of salt
- butter for the pan
:::

## And then

1. **Whisk** the flour, the salt and the eggs with a little of the milk until there are no lumps. Then add the rest of the milk.
2. **Wait** a quarter of an hour. The flour takes up the milk, and the batter gets thicker.
3. **Heat** a pan with a little butter. When it stops foaming, pour in a ladle of batter and turn the pan until it covers the bottom.
4. **Turn** the pancake when its top is dry, and give the other side half a minute.

::: hint
This card is the *Blank* template and thirty lines of **Custom CSS**, which you find above the editor. The block with
the ingredients is written as a class of its own, and the CSS says what that looks like.
:::
`,
    exampleCss: String.raw`:root {
  --page-size: A5;
  --margin-top: 14mm;
  --margin-bottom: 14mm;
  --margin-left: 14mm;
  --margin-right: 14mm;
  --font: "TeX Gyre Heros", sans-serif;
  --size: 9.5pt;
}

/* the title on a band of colour that goes to the edges of the page */
header { margin: -14mm -14mm 9mm; padding: 16mm 14mm 9mm; background-color: #f4c152; }
header .title { margin: 0; font-size: 38pt; line-height: 1; }
header .subtitle { margin: 3mm 0 0; font-size: 11pt; }
h2 { margin: 0 0 3mm; font-size: 12pt; color: #a3401f; }

/* ::: ingredients */
.ingredients { float: left; width: 38mm; margin: 0 8mm 6mm 0; padding: 4mm; background-color: #fdf3dc; }
.ingredients ul { margin: 0; padding: 0; list-style: none; }
.ingredients li { padding: 1.2mm 0; border-top: 0.4pt solid #e2c98c; }

/* the steps, with large numbers */
main > ol { margin: 0; padding: 0; list-style: none; counter-reset: step; }
main > ol > li { position: relative; margin: 0 0 4mm 54mm; padding-left: 8mm; counter-increment: step; }
main > ol > li::before { content: counter(step); position: absolute; left: 0; top: -1mm; font-size: 18pt; font-weight: bold; color: #f4c152; }

/* ::: hint */
.hint { clear: both; margin-top: 8mm; padding-top: 3mm; border-top: 0.4pt solid #e2c98c; font-size: 8.5pt; color: #6b5a3a; }
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
