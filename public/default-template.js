// The style sheet of the default template: the `@settings` comments
// (the format of Obsidian's Style Settings plugin, see the README) declare the settings that the
// Style sidebar shows, and the CSS uses them as custom properties (`var(--body-size)`) or, for
// `class-select` and `class-toggle` settings, as classes on <body>.
(function (root) {
  // the shared rules for environments, figures, references, ... (loaded first in the page)
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./templates/blocks.js");
  root.HELIUM_DEFAULT_TEMPLATE = `/* @settings
name: Page
id: page
settings:
  - id: document-page-size
    title: Page size
    type: variable-select
    default: A4
    options:
      - { label: A4, value: A4 }
      - { label: US Letter, value: letter }
      - { label: A5, value: A5 }
  - id: page-margin-top
    title: Top margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-bottom
    title: Bottom margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-left
    title: Left margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-right
    title: Right margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-numbers
    title: Page numbers
    type: class-select
    allowEmpty: false
    default: page-numbers-center
    options:
      - label: None
        value: page-numbers-none
      - label: Bottom left
        value: page-numbers-left
      - label: Bottom center
        value: page-numbers-center
      - label: Bottom right
        value: page-numbers-right
*/

/* @settings
name: Document defaults
id: body
use: text-style
selector: body
except: [space-before, space-after]
defaults:
  font: '"TeX Gyre Termes", serif'
  size: 11
  line-height: 1.45
  color: '#111111'
  align: left
settings:
  - id: paragraph-gap
    title: Paragraph spacing
    type: variable-number
    default: 0.75
    min: 0
    max: 4
    step: 0.05
    format: em
  - id: paragraph-indent
    title: Indent consecutive paragraphs
    type: variable-number
    default: 0
    min: 0
    max: 4
    step: 0.1
    format: em
  - id: link-color
    title: Link color
    type: variable-color
    default: '#0645ad'
  - id: link-underline
    title: Underline links
    type: class-toggle
    default: true
*/

/* @settings
name: Headings
id: headings
collapsed: true
use: text-style
selector: h1, h2, h3, h4, h5, h6
prefix: heading
except: [size, align, indent, widows, orphans]
units: { space-before: em }
defaults:
  weight: bold
  color: '#111111'
  line-height: 1.2
  space-before: 1
settings:
  - id: numbered
    title: Number the sections
    type: class-toggle
    default: false
  - id: h1-scale
    title: Title size
    type: variable-number
    default: 2
    min: 0.5
    max: 5
    step: 0.05
  - id: h2-scale
    title: Section size
    type: variable-number
    default: 1.45
    min: 0.5
    max: 4
    step: 0.05
  - id: h3-scale
    title: Subsection size
    type: variable-number
    default: 1.2
    min: 0.5
    max: 3
    step: 0.05
*/

/* @settings
name: Code
id: code
collapsed: true
use: text-style
selector: code, .codeblock
only: [font, size, color, weight, letter-spacing]
units: { size: em }
defaults:
  font: '"TeX Gyre Cursor", monospace'
  size: 0.86
settings:
  - id: code-background
    title: Block background
    type: variable-color
    default: '#f3f4f6'
*/

/* @settings
name: Block quotes
id: quote
collapsed: true
use: text-style
selector: blockquote
except: [indent]
units: { size: em, space-before: em, space-after: em }
defaults:
  color: '#555555'
settings:
  - id: quote-bar
    title: Bar color
    type: variable-color
    default: '#c8ccd4'
  - id: quote-indent
    title: Indent
    type: variable-number
    default: 14
    min: 0
    max: 80
    format: pt
*/

/* @settings
name: Theorems and other environments
id: env
collapsed: true
use: text-style
selector: :is(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark), :is(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark) :is(p, li)
except: [space-before, space-after, indent, align]
units: { size: em }
*/

/* umbruch does not resolve var() in @page rules; Umbruch Studio fills in the values of the settings
   there before rendering. */
@page {
  size: var(--document-page-size);
  margin: var(--page-margin-top) var(--page-margin-right) var(--page-margin-bottom) var(--page-margin-left);
}

/* The page numbers are named pages: a page takes the name of the body's \`page\`. */
body.page-numbers-left { page: numbered-left; }
body.page-numbers-center { page: numbered-center; }
body.page-numbers-right { page: numbered-right; }
@page numbered-left { @bottom-left { content: counter(page); font-size: 9pt; color: #555555; } }
@page numbered-center { @bottom-center { content: counter(page); font-size: 9pt; color: #555555; } }
@page numbered-right { @bottom-right { content: counter(page); font-size: 9pt; color: #555555; } }

body {
  margin: 0;
}
/* the fonts, sizes, colours, ... of body, headings, code, quotes and environments are the settings above:
   a "use: text-style" block adds a rule with them after this style sheet */
p { margin-top: 0; margin-bottom: var(--paragraph-gap); }
p + p { text-indent: var(--paragraph-indent); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }

h1, h2, h3, h4, h5, h6 {
  text-align: left;
  margin-bottom: 0.4em;
}
/* relative to the size of the body text: umbruch resolves em against the size that a heading has from its
   built-in style sheet (2em for h1), not against the parent's, so em would compound here */
h1 { font-size: calc(var(--body-size, 12pt) * var(--h1-scale)); }
h2 { font-size: calc(var(--body-size, 12pt) * var(--h2-scale)); }
h3 { font-size: calc(var(--body-size, 12pt) * var(--h3-scale)); }
h4 { font-size: calc(var(--body-size, 12pt) * 1.15); }
h5 { font-size: var(--body-size, 12pt); }
h6 { font-size: calc(var(--body-size, 12pt) * 0.9); }

body.numbered main h2::before { content: counter(section) " "; }
body.numbered main h3::before { content: counter(section) "." counter(subsection) " "; }
body.numbered main h4::before { content: counter(section) "." counter(subsection) "." counter(subsubsection) " "; }

ul, ol { margin-top: 0; margin-bottom: var(--paragraph-gap); }

a { color: var(--link-color); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
body.link-underline a:not(.xref) { text-decoration: underline; }
body.link-underline sup.footnote-ref a { text-decoration: none; }

blockquote {
  margin: 0 0 var(--paragraph-gap) 0;
  padding-left: var(--quote-indent);
  border-left: 3pt solid var(--quote-bar);
}

.codeblock {
  line-height: 1.35;
  background-color: var(--code-background);
  padding: 0.8em;
  margin: 0 0 var(--paragraph-gap) 0;
  text-align: left;
}
math[display="block"] { margin-top: var(--paragraph-gap); margin-bottom: var(--paragraph-gap); }

/* the title block, see template.html */
header { margin-bottom: 1.5em; }
header .title { margin: 0 0 0.25em 0; line-height: 1.1; }
header .subtitle { margin: 0 0 0.6em 0; font-size: calc(var(--body-size, 12pt) * 1.2); }
header .author { margin: 0 1.2em 0 0; }
header .date { margin: 0.3em 0 0 0; color: #555555; }
header .abstract {
  margin: 1em 0 0 0;
  padding-left: var(--quote-indent);
  border-left: 3pt solid var(--quote-bar);
}
` + (root.HELIUM_BLOCKS_CSS ?? "");
  // first in the list of templates (public/templates/*.js add the others)
  (root.HELIUM_TEMPLATES ??= []).unshift({ id: "default", name: "Default", description: "A plain document in one column, with options for every kind of text.", html: root.HELIUM_TITLE_BLOCK_HTML, css: root.HELIUM_DEFAULT_TEMPLATE });
})(typeof self !== "undefined" ? self : globalThis);
