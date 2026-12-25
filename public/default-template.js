// The style sheet of the default template: the `@settings` comments
// (the format of Obsidian's Style Settings plugin, see the README) declare the settings that the
// Style sidebar shows, and the CSS uses them as custom properties (`var(--size)`) or, for
// `class-select` and `class-toggle` settings, as classes on <body>.
(function (root) {
  // the shared rules for environments, figures, references, ... (loaded first in the page)
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./templates/blocks.js");
  root.HELIUM_DEFAULT_TEMPLATE = `/* @settings
name: Page
id: page
settings:
${root.HELIUM_PAGE_OPTIONS({ top: 25, bottom: 25, left: 25, right: 25, numbers: "center" })}*/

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
    default: 1.45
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
  - id: hyphenate
    title: Hyphenation
    type: class-toggle
    default: false
  - id: indent
    title: Indent paragraphs instead of spacing
    type: class-toggle
    default: false
  - id: paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 0.75
    min: 0
    max: 2
    step: 0.05
    format: em
  - id: text-color
    title: Text color
    type: variable-color
    default: '#111111'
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
settings:
  - id: numbered
    title: Number the sections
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
  - id: heading-color
    title: Color
    type: variable-color
    default: '#111111'
  - id: title-size
    title: Title size
    type: variable-number
    default: 2
    min: 1
    max: 4
    step: 0.05
  - id: section-size
    title: Section size
    type: variable-number
    default: 1.45
    min: 0.8
    max: 3
    step: 0.05
  - id: subsection-size
    title: Subsection size
    type: variable-number
    default: 1.2
    min: 0.8
    max: 3
    step: 0.05
*/

/* @settings
name: Code
id: code
collapsed: true
settings:
  - id: code-font
    title: Font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Cursor", monospace'
    options:
      - { label: TeX Gyre Cursor (mono), value: '"TeX Gyre Cursor", monospace' }
  - id: code-size
    title: Size
    type: variable-number
    default: 0.86
    min: 0.5
    max: 1.5
    step: 0.02
    format: em
  - id: code-background
    title: Block background
    type: variable-color
    default: '#f3f4f6'
*/

/* umbruch does not resolve var() in @page rules; Umbruch Studio fills in the values of the settings
   there before rendering. */
@page {
  size: var(--page-size);
  margin: var(--margin-top) var(--margin-right) var(--margin-bottom) var(--margin-left);
}
${root.HELIUM_PAGE_NUMBERS_CSS("font-family: var(--font); font-size: 9pt; color: #555555;")}

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: var(--text-color);
  text-align: var(--align);
}
body.hyphenate { hyphens: auto; }
p { margin-top: 0; margin-bottom: var(--paragraph-spacing); }
body.indent main p { margin-bottom: 0; }
body.indent main p + p { text-indent: 1.2em; }
strong, b { font-weight: bold; }
em, i { font-style: italic; }

h1, h2, h3, h4, h5, h6 {
  font-family: var(--heading-font);
  font-weight: bold;
  color: var(--heading-color);
  line-height: 1.2;
  text-align: left;
  hyphens: manual;
  margin-top: 1em;
  margin-bottom: 0.4em;
}
/* relative to the size of the body text: umbruch resolves em against the size that a heading has from its
   built-in style sheet (2em for h1), not against the parent's, so em would compound here */
h1 { font-size: calc(var(--size) * var(--title-size)); }
h2 { font-size: calc(var(--size) * var(--section-size)); }
h3 { font-size: calc(var(--size) * var(--subsection-size)); }
h4 { font-size: calc(var(--size) * 1.15); }
h5 { font-size: var(--size); }
h6 { font-size: calc(var(--size) * 0.9); }

body.numbered main h2:not(.unnumbered)::before { content: counter(section) " "; }
body.numbered main h3:not(.unnumbered)::before { content: counter(section) "." counter(subsection) " "; }
body.numbered main h4:not(.unnumbered)::before { content: counter(section) "." counter(subsection) "." counter(subsubsection) " "; }

ul, ol { margin-top: 0; margin-bottom: var(--paragraph-spacing); }

a { color: var(--link-color); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
body.link-underline a:not(.xref) { text-decoration: underline; }
body.link-underline sup.footnote-ref a { text-decoration: none; }

blockquote {
  color: #555555;
  margin: 0 0 var(--paragraph-spacing) 0;
  padding-left: 14pt;
  border-left: 3pt solid #c8ccd4;
}

.codeblock {
  line-height: 1.35;
  background-color: var(--code-background);
  padding: 0.8em;
  margin: 0 0 var(--paragraph-spacing) 0;
  text-align: left;
}
code, .codeblock { font-family: var(--code-font); font-size: var(--code-size); }
math[display="block"] { margin-top: var(--paragraph-spacing); margin-bottom: var(--paragraph-spacing); }

/* the title block, see template.html */
header { margin-bottom: 1.5em; }
header .title { margin: 0 0 0.25em 0; line-height: 1.1; }
header .subtitle { margin: 0 0 0.6em 0; font-size: calc(var(--size) * 1.2); }
header .author { margin: 0 1.2em 0 0; }
header .date { margin: 0.3em 0 0 0; color: #555555; }
header .abstract {
  margin: 1em 0 0 0;
  padding-left: 14pt;
  border-left: 3pt solid #c8ccd4;
}
` + (root.HELIUM_BLOCKS_CSS ?? "");
  // first in the list of templates (public/templates/*.js add the others)
  (root.HELIUM_TEMPLATES ??= []).unshift({ id: "default", name: "Default", description: "A plain document in one column, with options for the page, the text and the headings.", html: root.HELIUM_TITLE_BLOCK_HTML, css: root.HELIUM_DEFAULT_TEMPLATE });
})(typeof self !== "undefined" ? self : globalThis);
