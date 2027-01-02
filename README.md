# Umbruch Studio

Write Markdown with TeX math, citations and cross-references, and get a typeset PDF, all in the browser:
**[app.umbruch.dev](https://app.umbruch.dev)**. There is no account and nothing to install, and your text is not sent
to a server.

![The editor with the example that a first visit opens, and its page: a two-column article with a figure, equations, a theorem and a table](docs/screenshot.png)

## Why

LaTeX and [Typst](https://typst.app) set good pages from languages of their own. Here the document is HTML and its
design is CSS. What you know from the web carries over, a style is a CSS file, and the text is Markdown, which other tools read too. Browsers can print HTML, but they fill a paragraph line by line by default, and have neither
footnotes nor floats that go to the top of a page.

[Umbruch](https://github.com/manuel-rhdt/umbruch), the layout engine behind the Studio, adds what is missing. It is
written in Rust and does its own layout, without a browser engine. The Studio adds what an author needs before the
layout: math, citations, cross-references, theorems and styles. It is meant for articles, reports, lecture notes
and letters.

## How it works

1. **Markdown to HTML.** [markdown-it](https://github.com/markdown-it/markdown-it) reads the text,
   [Temml](https://temml.org) turns TeX math into MathML, and [citeproc-js](https://github.com/Juris-M/citeproc-js)
   formats the citations from a BibTeX or CSL JSON file.
2. **HTML to pages.** Umbruch runs as WebAssembly in a worker. It chooses all line breaks of a paragraph together (the
   method of Knuth and Plass that TeX uses) and the page breaks of the whole document together. Equations are set from
   the MathML with an OpenType math font. Numbers and references are CSS counters and `target-counter()`.
3. **Pages to preview and PDF.** The preview is painted from the layout with
   [Vello](https://github.com/linebender/vello) on the CPU. The PDF is written from the same layout and is tagged for
   screen readers.

You can also work with your own editor and without the browser: a [command line](#on-your-computer) builds the same
project folder with the same code. The design of the first step is in [docs/pipeline.md](docs/pipeline.md).

## Limits

- The document is stored only in the browser, which may clear it (Safari does after about a week without a visit).
  **Export → Project** saves a copy. There is no collaborative editing.
- It reads TeX math, not LaTeX documents. There is no TikZ; figures are SVG, PNG or JPEG files.
- The built-in fonts cover Latin, Greek, Cyrillic and math, but not CJK, Arabic or emoji.
- Umbruch supports [much of CSS](https://github.com/manuel-rhdt/umbruch/blob/master/docs/features.md), not all of it.
- Exported HTML shows no numbers in cross-references, because browsers lack `target-counter()`.

## Roadmap

- [ ] Open projects from GitHub and commit changes to them. The code is here
  ([GitHub projects](#github-projects)), but the public site has it switched off, since the sign-in needs a server
  route that is not deployed.
- [x] Styles of one's own: any CSS file
- [x] The same documents without the browser, with a command line
- [ ] Fonts for more scripts, loaded when a document needs them
- [ ] Reference numbers in exported HTML

The smaller steps are in the [to-do list of the pipeline](docs/pipeline.md#order-of-work).

## Privacy

The text and the files of a document stay in the browser. The page loads fonts and libraries from Google Fonts,
jsDelivr and cdnjs, and loads more when a document needs them: the citation processor, the language files of a
citation style, a web font that you choose. Those requests tell the servers what is loaded, not what you write.
Cloudflare hosts the site and counts visits.

## Using it

The page turns the Markdown and the style settings into one HTML document and hands it to umbruch. The
**Generated HTML** switch above the editor shows that generated document (read-only). Raw HTML inside the
Markdown passes through.

The sidebar holds only what belongs to the document. **Style** has the style and its options, and changes the custom
CSS. **Document** has what the text says about itself: the fields of the front matter and the outline. **Input** at its
top says what the source is: Markdown, HTML that gets the style, or a complete HTML document that is sent to
Umbruch as it is, with its own CSS. **Files** has the images and the bibliography. The settings of the editor itself
(its font) are in the **Aa** menu above the editor and stay in the browser.

## Writing

**Double-click** a word in the preview to go to it in the source, as with SyncTeX. The arrow button above the editor, or
Ctrl/⌘ + Shift + Enter, shows the place of the cursor in the preview. On a phone both switch to the other pane. The word
is found by the words around it (`source-sync.js`); what the style sheet writes, such as "Theorem 1", goes to the
nearest word of the source, and a work in the bibliography goes nowhere.

**Syntax** above the editor opens a short reference under the text. A click inserts an entry at the cursor, a block after
the paragraph that the cursor is in, and a field into the front matter. The entries are in `syntax-help.js`, and a test
runs each of them.

### Document structure

A document may begin with fields in YAML between two lines `---`, the front matter. It holds what the document says,
and the [style](#text-structure-style) decides where and how it is shown:

```yaml
---
title: On *Gaussian* integrals
subtitle: A short note
author:
  - name: Ada Example
    affiliation: University of Examples
    email: ada@example.org
  - Bo Example
date: 28 November 2026
abstract: |
  We compute ...
lang: en
bibliography: assets/refs.bib
---
```

- One line is inline Markdown, so math and emphasis work in a title. A text of several lines, written with `|`, is block
  Markdown (paragraphs, lists). A list is a list, and every item follows the same rule.
- `author` is one author or a list, and each is a name or has a `name`, an `affiliation` and an `email`.
- A value with a colon needs quotes: `title: "Gauss: a note"`.
- The Studio reads `lang` (for hyphenation and the words that the style sheet writes, such as "Figure"), `bibliography`, `csl` and `reference-section-title` itself, whatever the
  style.

The **Document** sidebar lists the fields that the style shows. Choose one to go to it, or to add it if the document does
not have it. Any other field is listed too, with the name that was probably meant. It is in the HTML but hidden, until [a rule
of yours](#the-html) shows it.
The command line prints a note for each. Errors in the YAML appear in the log.

### Markdown extensions

Besides math, the Markdown follows [Pandoc](https://pandoc.org/MANUAL.html) and
[Quarto](https://quarto.org/docs/authoring/cross-references.html) where they have a syntax for something:

- headings without an id get one from their text, as in Pandoc: `## Main result` can be linked to as `#main-result`
- appendices: `## Derivation {.appendix}` on a section of the top level gives it a letter instead of a number, and what is
  in it counts as A.1. References to it say “Appendix A”.
- attributes: `## Intro {#sec-intro .unnumbered}`, `[link](url){target=_blank}`, and spans `[text]{.smallcaps}`
- fenced divs: `::: {.theorem #thm-main title="Gauss"}` … `:::` become `<div>` with that id, class and
  attributes; the first paragraph starts with an empty `<span class="head">` (carrying the title) for the
  style to put the label on
- labelled equations: `$$ … $$ {#eq-gauss}` becomes `<div class="equation" id="eq-gauss">`
  (or `\label{eq:gauss}` inside the math, as in LaTeX; an explicit `{#…}` wins). The id is kept as written, and
  `@eq:gauss` and `@eq-gauss` both refer to it
- macros: `\newcommand`, `\renewcommand`, `\providecommand`, `\DeclareMathOperator` and `\def` at the start of a
  formula hold for the formulas after it and for the title block, for example in a `$$ … $$` block of their own at the top of
  the text, which prints nothing. Later in a formula they hold only there. A default value for an argument
  (`\newcommand{\x}[1][a]{…}`) is not supported. The log names the line of a formula with an error
- cross-references: `@sec-intro`, `@eq-gauss`, `@fig-…`, `@tbl-…`, `@thm-…`, `@lem-…`, `@cor-…`, `@prp-…`,
  `@cnj-…`, `@def-…`, `@exm-…`, `@exr-…` become `<a class="xref xref-sec" href="#sec-intro">`; the text
  ("Section 2.1", "(3)", "Theorem 1") is generated by the style sheet with `target-counter()`. A section that has no
  number on the page is referred to by its title. A missing
  target gets `xref-missing` (shown as ??)
  (or the link form `[](#sec-intro)`, as in plain Markdown: a link without text to an id of one of these kinds;
  a link with text stays an ordinary link)
- footnotes `[^1]` float to the page's footnote area in ordinary text flow. The stylesheet can customize
  `.footnote`, `::footnote-call`, `::footnote-marker`, and the `@footnote` rule inside `@page`.
- fenced code uses its language tag for syntax coloring in the generated HTML and PDF. Examples include
  `js`, `ts`, `json`, `python`, `sh`, `html`, `xml`, `css`, `c`, `cpp`, and `java`.
  Unlabeled fences and unsupported languages render as plain code.
- definition lists

The blocks styled by `styles/blocks.css`, which every style imports: `theorem`, `lemma`, `corollary`, `proposition`, `conjecture`,
`definition`, `example`, `exercise` (numbered with one shared counter), `remark`, `proof` (with ∎), `solution`, `figure`
(the last paragraph is the caption, or else the text of a single image), `table` (the first paragraph is the caption), `note`, `tip`, `warning`,
`important`, and the spans `smallcaps`, `underline`, `mark`. `:::: columns` with a `::: column` for each puts text side
by side. Their labels are in English, German, French, Spanish,
Italian, Dutch or Portuguese, after `lang`; every other language gets English. The words are custom properties, so the
custom CSS can change them: `body { --word-figure: "Fig."; }`.

An image with a caption that is a paragraph of its own is a numbered figure, as in Pandoc: `![The caption](assets/a.png){#fig-a
width=60%}`. The caption is also the text alternative, unless there is an `alt="..."`. A backslash after the image keeps it
an ordinary image, and one with an empty caption is never a figure. `::: figure` is for anything else that needs a
caption, and for a figure that floats.

`styles/blocks.css` also has what keeps any content on the page, for all styles: headings stay with their text,
tables and code of up to seven rows stay whole and longer ones are split with at least four on each page, images fit the
page, and words that are longer than a line are broken. `test/stress.test.js` lays out difficult documents with every
style.

Sections are written with `#` or with `##`. If the title is in the front matter, or if there are several `#`, then `#`
is a section; a single `#` without a title in the front matter is the title of the document, and its sections are `##`.
In the HTML a section is always an `<h2>`. The option **Number the sections** of a style shows the numbers, for three
levels, except for a section with the class `unnumbered`.

## Saving, export and import

The document is saved in the browser's `localStorage`. A tab does not overwrite a newer version that another
tab saved: it says so and offers to download its copy, reload or overwrite. Below the sidebar, **Export** offers:

- **Project (.zip)**: everything, as a folder that the [command line](#on-your-computer) builds to the same PDF: `main.md`,
  `custom.css` (the style, the options that were changed, and your rules), the style sheets that it imports, `settings.json`,
  `assets/` and a short `README.md`. **Import** opens it again and replaces the document.
- **HTML and CSS (.zip)**: the document as umbruch gets it: `index.html`, `style.css` (with the values of the options
  and embedded web fonts) and the images it uses. Browsers do not show the numbers of cross-references (see above).
- **Markdown (.md)**: the source alone.

**Import** also reads a single `.md` file, `custom.css`, any other `.css` file as [a style](#a-style-of-your-own), and the `.json`
files of older versions. A document of an older version, which had a template, gets the style of the same name.
The **Generated HTML** switch shows the `index.html` of the export.

### Workspace files

Open the **Files** sidebar tab and choose **Add files…**. Files live under `assets/`, and style sheets next to `main.md`. Use **Insert** next
to a file to add its relative path in the editor. For a PNG, JPEG, or SVG, this inserts a Markdown image
such as `![Diagram](assets/diagram.png)`, which appears in the preview and PDF. Other files are inserted
as links and can be downloaded from the Files tab.

Choose **Download web images** to save external Markdown images under `assets/` and update their
references in the editor. It supports PNG, JPEG, and SVG images from hosts that allow the browser
to read them. Umbruch Studio leaves the original references in place for failed downloads.

Workspace files are cached in the browser alongside the local draft. **Export → Project** includes
them. In a linked GitHub project, **Save** commits the files as ordinary binaries
under its `assets/` directory, and **Open project** restores them from the same commit as the document.
A file you remove from the workspace is removed from the GitHub project on the next Save.

### Citations and bibliographies

Add your references as a **BibTeX** (`.bib`) file, or export **CSL JSON** from your reference manager, using
the **Files** sidebar. Put its workspace path in the front matter of `main.md`.

```markdown
---
bibliography: assets/references.bib   # or assets/references.json
---

See [@doe2024, pp. 12–14; @roe2021]. As Doe [-@doe2024] shows ...
```

The citation key is the key of the BibTeX entry or the `id` of the CSL JSON entry. BibTeX is converted to CSL
JSON by [citation-js](https://citation.js.org/), which turns LaTeX accents and simple math into Unicode
(`M{\"u}ller` is Müller, `$\alpha$` is α) and `10--20` into a page range. `[@a; @b, pp. 3–4]` is a parenthetical citation (a
locator is `p.` or `pp.` and digits, or just digits), and `[-@a]` leaves out the author: `Doe [-@a]` is "Doe (2024)",
and "Doe [3]" in a numeric style. In an in-text style, `@a` is short for `[@a]`. In a note style, citations
become notes that are numbered together with the Markdown footnotes. A bracketed citation with a key that is not
in the bibliography stays as written and is named in the log; an `@word` without brackets that is not a key is
ordinary text, and so are citations inside code, links and `\[`. A key of the bibliography wins over a
cross-reference such as `@thm:doe`.

Each work in a citation links to its entry, `<a class="xref xref-cite" href="#ref-doe2024">`, and looks like the text
around it, as cross-references do; `a.xref-cite { color: #1a4d8f; }` in the custom CSS colours the citations. In a note
style the title of the work is the link. Where a style puts brackets around numbers, a citation of several works,
`[1, 2]`, has no link for the numbers next to a bracket, because citeproc-js 2.5.0 does not call its hook for them.

The texts of the citations and of the bibliography are those of citeproc-js, unchanged. Its option for links is on,
so a DOI or web address that the style prints is a link. It has two bugs in 2.5.0: an address without `https://`
links to doi.org, and a DOI with `<` or `>`, as in older Wiley articles, is encoded twice, which breaks its link and
in some styles the printed DOI.

The bibliography is added at the end of the document, headed "References" (in the language of `lang`;
`reference-section-title` changes it). To put it elsewhere, for example before the appendices, write an empty block with
the id `refs` there. As in Pandoc, it then has only the heading that you write:

```markdown
# References {.unnumbered}

::: {#refs}
:::

# Derivation {.appendix}
```

The default is a simple author–date style (`public/csl/author-date.csl`).
For a journal's or publisher's style, add an independent `.csl` file from the
[CSL style repository](https://www.zotero.org/styles) to **Files** and set `csl: assets/your-style.csl`. Set
`lang` to a language tag such as `fr-CA`, `cy` or `pt-BR` for localized terms; a style's `default-locale`
takes precedence, an unlisted dialect falls back to the language's primary one, and a language without a
locale uses US English. Missing files and unknown keys appear in the compile log.

[citeproc-js](https://citeproc-js.readthedocs.io/) is loaded when a document first has a `bibliography`, as an ES
module from jsDelivr at the pinned version 2.5.0, and so is citation-js (0.9.0) for a `.bib` file. A module import
cannot carry an integrity hash, so this runs code from that CDN; vendoring it into `public/` is on the to-do list.
The locale files are fetched from jsDelivr as well, at a pinned commit of the CSL locales repository, only for the
languages the document and the style need, so those requests tell jsDelivr which languages are used.
`public/csl/locales-en-US.xml` and `locales.json` are kept locally. The [CSL
locales](https://github.com/citation-style-language/locales/tree/1d8cae8dcf374f0afc637d4b2085ccba99efde97) are by
the [Citation Style Language project](https://citationstyles.org/) and its contributors and are distributed under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). citeproc-js escapes the texts of the bibliography
and of the style, so a reference cannot bring other elements or attributes into the document.

### GitHub projects

When the GitHub App integration is enabled, choose **Open from GitHub**, sign in, and select an installed
repository and branch. Use **Open project** to load that project on any device, or **Use current document**
to start a project in an unused location. The project lives in the repository root or the folder you enter.
The branch needs an initial commit, such as a README added when creating the repository.

Click **Save** or press **Ctrl/⌘ + S** to commit changed project files together. The status shows a link to
the commit. Umbruch Studio uses `main.md` for the Markdown, `custom.css` for the style with its options and your
rules, other `.css` files for styles of your own, and `settings.json` for the name. These are ordinary files you can edit outside Studio.
Typing saves a browser draft. If the project files changed on GitHub, compare the two versions before
opening the GitHub copy or saving the local draft over the version you reviewed.

Projects saved by the earlier GitHub feature can still be opened from `workspace.json`. Use **Open an older JSON
backup** for a custom path. The next Save writes the split files alongside the old backup when you select its folder.

GitHub project storage is currently disabled in the public deployment. The Cloudflare Static Assets deployment
does not include an active OAuth exchange endpoint. Re-enabling it requires a separate Worker route and GitHub
App configuration; it is not part of this hosting migration.

## Text, structure, style

A document has three parts, and each has one place:

- **The text** is `main.md`: what the document says, with the front matter.
- **The structure** is HTML that the Studio makes from it. It is the same for every document and every style.
- **The style** is CSS, and nothing else. It decides which fields are on the page, where, and how all of it looks, as a LaTeX
  document class does.

The custom CSS, `custom.css`, holds all that you decide about the look. Its first line chooses a style, the options are
variables below it, and your own rules follow:

```css
@import "book.css";

:root {
  --size: 12pt;
  --numbered: no;
}

main h2 { color: #8b1e3f; }
```

**Change…** in the **Style** sidebar changes the `@import`, and the options there change the variables, so it does not
matter where you do it. Both keep your rules. Without an `@import` the style is `default.css`.

### The HTML

**Generated HTML** above the editor shows it. Only what the document has is there, in this order:

```html
<header>
  <div class="letterhead"> ... </div>       from: .name and .contact
  <div class="address"> ... </div>          to, with the sender again in .return and the lines in .to
  <p class="course"> ... </p>
  <h1 class="title"> ... </h1>
  <p class="subtitle"> ... </p>
  <div class="authors">                     a .author for each, with .name, .affiliation and .email
  <p class="date"> ... </p>                 then .due and .subject
  <div class="abstract">                    an empty .abstract-title, for the style to put a word on, and the text
  <div class="field field-version">         any other field of the front matter, here `version`
</header>
<nav class="toc"> ... </nav>                the headings as nested lists, after an empty .toc-title
<main> ... </main>                          the text
```

The sections of the text are `h2`, the levels below `h3` and `h4`, and the blocks have the classes of
[the Markdown extensions](#markdown-extensions). A list in an unknown field becomes a `.field-item` for each item, and a map a
`.field-<key>` for each key.

A style shows the fields that it is made for, and the others are hidden. To show one, give it a rule. With `version: 3` in the
front matter, this puts it at the end of the title block:

```css
.field-version { display: block; text-align: center; }
.field-version::before { content: "Version "; }
```

Elements can change places with `display: flex` and `order` on `header`. `public/structure.js` makes the HTML.

### A style of your own

It is a CSS file next to `main.md`, which the custom CSS imports like any other: `@import "thesis.css";`. **Change… → Add a
style…** adds a file and chooses it, and **Download this style** gives you one to start from. A style can import another
and change only what is different, which is usually the shortest way:

```css
/* @style
name: Thesis
description: The book with the title page of our faculty.
fields: [title, author, date, supervisor]
*/
@import "book.css";

:root { --size: 12pt; }
.field-supervisor { display: block; text-align: center; margin-top: 2cm; }
```

The `@style` comment is for the chooser and the **Document** sidebar, and can be left out. One that starts from nothing should
import `blocks.css`, which has the labels of theorems and figures, the numbers of equations, footnotes, and the rules that keep
tables and images on the page. Its rules use `:where()`, so any rule of yours wins.

The name in an `@import` is a path relative to the file, as everywhere in CSS, and so is `url(assets/logo.svg)`. A file of the
document wins over a style of the Studio with the same name. Conditions such as `@import "x.css" print;` work, and `layer()` and
`supports()` do not. No release of umbruch reads `@import` yet, so the Studio puts the files together (`public/css-imports.js`).

For a single block or word, a class is enough. Write its rule in the custom CSS, and use it as `::: {.remark}` or
`[text]{.remark}`:

```css
.remark { font-size: 0.9em; color: #336699; }
```

### Options

Every option is a CSS variable that the style sets in `:root`. The sidebar shows those that the style describes in `@settings`
comments, in the format of Obsidian's [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin: a YAML
document with a `name`, an `id`, optionally `collapsed: true`, and a list of `settings`. The default is the value in `:root`:

```css
/* @settings
name: Body text
id: body
settings:
  - id: size
    title: Font size
    type: variable-length
    min: 6
    max: 30
    step: 0.5
    format: pt
  - id: link-underline
    title: Underline links
    type: class-toggle
*/
:root { --size: 11pt; --link-underline: yes; }
body { font-size: var(--size); }
body.link-underline a { text-decoration: underline; }
```

- `variable-length`, `variable-number`, `variable-number-slider`, `variable-select`, `variable-color` and `variable-text` are used with `var()`.
- `class-toggle` and `class-select` decide which rules apply: they put a class on `<body>`. In the CSS their values are `yes` and
  `no`, or the class without `<id>-` in front (`--page-numbers`: `none`, `left`, `center`, `right`); anything else is an
  error in the log. They can only be set in `:root`, not for a part of the document.
- The sidebar takes a `variable-length` in any unit: `25mm`, `1in`, `calc(10mm + 1em)`. A number without a unit keeps the one that
  was there, and the arrow keys go up and down. `min`, `max` and `step` are in the unit `format`. A `variable-number` has no
  other unit than its `format`.
- `heading` and `info-text` only add text to the sidebar.

Only the last value in a `:root` rule at the top level counts for the sidebar. A value that an option does not offer, such as
a font that is not in the list, works as well, and the sidebar shows it as it is. In `@page` rules the Studio fills in the values itself.
Compared with Style Settings, `variable-length` is new, numbers may have `min`, `max` and `step`, colours are `#rrggbb` only, and the other types
are not supported. A block or setting that cannot be read is listed in the sidebar and left out.

The sidebar shows the options that many styles have under **Text and page**, in the same order for each. They have the same `id`
in every style, so the values that you changed stay when you choose another one:

- in `blocks.css`, and so in every style: `font`, `heading-font`, `math-font`, `code-font`, `heading-color`, `section-size`,
  `subsection-size`, `code-size` and `code-background`. The sizes of headings and code are relative to the text.
- in the styles that have a use for them: `page-size`, `margin-top` (`-bottom`, `-left`, `-right`), `page-numbers`,
  `running-header`, `contents` (the table of contents), `size`, `line-height`, `align`, `hyphenate`, `indent`,
  `paragraph-spacing`, `text-color`, `link-color`, `title-size`, `numbered` and `accent`.

The running header can be any `content` of CSS, also a text: `--running-header: "Draft of May";`.

### The styles of the Studio

**Examples** in the toolbar (on a phone, at the top of the sidebar) opens a finished document for each, with its CSS and files. It
replaces the current document, and asks before it does if that is not an example without changes.

- **Default** (`default.css`): plain, for any short text.
- **Letter (DIN 5008)** (`letter.css`): the front matter holds the sender (`from`, with `name`, `address`, `phone` and `email`), the
  recipient (`to`, a list of lines, placed in the window of a DL envelope), the place and date (`date`) and the
  `subject`. Fold and punch marks, a return address line. The measures of the page follow the standard and are no options.
- **Article (two columns)** (`article.css`): the title block spans the page, the text is set in one to three columns.
- **Report** (`report.css`): a title page (with the abstract as the summary), the sections are numbered
  (optionally each on a new page), and the running header shows the current section or the title.
  A table of contents is an option, as in Default and Article.
- **Book or thesis** (`book.css`): a title page, the abstract, the table of contents and chapters (the sections of the top level), with
  running headers, page numbers that begin with the text, and figures, equations and theorems numbered by chapter. With
  **Left and right pages** the margins are mirrored and every chapter starts on a right page. There are no parts
  or lists of figures.
- **Slides** (`slides.css`): a title slide, then a slide for every section, in 16:9 or 4:3. `---` starts a slide without a title,
  `## Part two {.section}` makes one with nothing but the heading, and what does not fit goes on to the next page. The
  pages are as small as those of LaTeX's beamer, so the font sizes are those of a text. There are no steps within a
  slide.
- **Problem sheet** (`sheet.css`): numbered exercises, `::: {.exercise title="Pendulum" points=4}`, each with a `::: solution` that one
  option shows or hides, so the sheet and its solutions are one document. The items of a list in an exercise are (a),
  (b), ... The front matter holds the `title`, the `course`, the `author`, the `date` and the day it is `due`. The PDF
  of a sheet without the solutions does not contain them, but **Project** and **HTML** in **Export** do.
- **Blank** (`blank.css`): hardly a design, only the page, the font and `blocks.css`: for a document that gets its look from the
  custom CSS. Its example, a recipe card, is one that none of the other styles could be.

To add one to the Studio, put it into `public/styles/` with an example in `public/examples/<id>/`, which is a project folder,
add its `id` to `public/style-library.js` (and to the `import`s of `worker/src/worker.js`), and run `node scripts/style-previews.js`, which
paints the pictures of the chooser (a test fails when they are out of date). The sidebar adds a missing field with its
value from the example.

## On your computer

An exported project builds to the same PDF without the browser, so you can write in your own editor and keep the project in
git. Install the command line, which needs [Node.js](https://nodejs.org) 20 or newer:

```bash
npm install -g github:manuel-rhdt/umbruch-studio
```

Then unzip a project (**Export → Project**), or make a folder with a `main.md`, and:

```bash
umbruch-studio my-project              # writes my-project.pdf
umbruch-studio my-project --watch      # and again after every change
umbruch-studio my-project -o my-project.html
```

With `--watch` and a PDF viewer that reloads the file (Skim, Okular, SumatraPDF, Zathura or the one of VS Code), this is the
preview of the Studio next to your own editor. `npx github:manuel-rhdt/umbruch-studio my-project` runs it once without installing.

`main.md` is the only file that the folder needs. `custom.css` chooses the style; the styles of the Studio are part of the
command, and one in the folder with the same name is used instead. The command runs the same code as the page
(`public/pipeline.js`), so the HTML is the same. Problems of the document and the warnings of umbruch go to standard error.

The first run downloads umbruch as WebAssembly, in the version that `package.json` names, and checks it. This and the web fonts and
languages for citations that a document asks for are kept in `~/.cache/umbruch-studio` (`UMBRUCH_STUDIO_CACHE` changes the
place), so the network is not needed after that. The site runs a newer umbruch, built from its main branch, so small differences
in the layout are possible until the next release. A build in `public/umbruch` is used instead if there is one.

**Other ways.** [umbruch](https://github.com/manuel-rhdt/umbruch) itself is a command line that turns HTML and CSS into a PDF, and a Python
package. It does not read Markdown. Use it for HTML that you make with something else, or on the `.html` from above; it
also finds the fonts of your computer, and with `--no-system-fonts` it uses only its own, as the Studio does. Pandoc with umbruch works too, and
reads much of the same Markdown, but its HTML is different, so the styles here do not fit it as they are. For a server or a script without
Node.js there is the [PDF API](#pdf-api).

## Fonts

Every style has four font options, for the text, the headings, the math and the code. They are `--font`, `--heading-font`,
`--math-font` and `--code-font` in `blocks.css`, which also uses them, so a style of your own that imports it has them too.

Built into umbruch are TeX Gyre Termes (Times-like serif), TeX Gyre Heros (Helvetica-like sans), TeX Gyre Cursor
(Courier-like mono), STIX Two Math and Latin Modern Math. The WebAssembly build cannot read the fonts installed on the
computer.

### Fonts from the web

The font options also list the families of `public/web-fonts.js`: Computer Modern, the fonts of LaTeX, from the npm package
`computer-modern`, and a selection of [Google Fonts](https://github.com/google/fonts), among them Noto Sans Math for formulas.
All have the SIL Open Font License. When a compile finds one of them in the style sheet, the page fetches its files from
jsDelivr, keeps them in the browser's Cache API and adds them to the document as `@font-face` rules with `data:` URIs. Only
the font file requests leave the machine, but they tell jsDelivr which families are used. If a file cannot be loaded
(offline), the log says so and the generic family at the end of the font stack is used. The comment at the top of the file
says how to add a family.

### A font of your own

Put the file (OTF, TTF, WOFF or WOFF2) into `assets/` and name it in the custom CSS. A font for math needs the OpenType table `MATH`, or umbruch uses
another one:

```css
@font-face { font-family: "Pagella Math"; src: url("assets/texgyrepagella-math.otf"); }
:root { --math-font: "Pagella Math", math; }
```

## Scripts without a built-in font

The module does not contain the large Noto fallback fonts, so CJK, emoji and the less common scripts (Arabic,
Indic, ...) are not drawn: the log lists the characters that had no font. Latin, Greek, Cyrillic and math are
covered. A build with those fonts is 32 MB (`scripts/build-viewer.sh /path/to/umbruch --features embedded-fonts`). Loading them on demand is not implemented yet.

## Inside: how umbruch runs

`umbruch_wasm` (in the umbruch repository) wraps the layout engine and PDF writer: `render(html)` returns the PDF
bytes and the warnings. The fonts are built into the module, and the browser build has no file system and no
system fonts, so the output is the same on every machine and only `data:` URIs load (images, `@font-face`).
The page runs it in a Web Worker, so typing does not stall while a long document is laid out. The worker loads the
module on the first compile (about 14 MB, 6.6 MB compressed; the browser caches it), and is replaced if the engine
crashes or a request takes longer than 60 s.

`scripts/build-viewer.sh /path/to/umbruch` builds the module of the page from a checkout of umbruch, which it does
not change, and installs it in `public/umbruch/`. It needs Rust with the `wasm32-unknown-unknown` target and the
`wasm-bindgen` command of the version that umbruch pins (the script says which).

`scripts/fetch-umbruch.sh` downloads the newest [release](https://github.com/manuel-rhdt/umbruch/releases)
(`umbruch-wasm-<tag>.tar.gz`) and checks its SHA-256 against the `.sha256` file published with it. To pin a
release, run `UMBRUCH_VERSION=v0.5.4 scripts/fetch-umbruch.sh`. A release has no `CpuViewer`, so it runs the tests
and the command line, but the page reports that the build cannot show a preview.

The toolbar shows which umbruch the page runs (not on narrow screens): the release, or for a build from a checkout
what `git describe` says, such as `v0.8.2+3 (1a2b3c4)`. The script writes this to `public/umbruch/version.json`.

## The preview

The worker paints the pages with Vello CPU straight from umbruch's layout, with no PDF in between, and sends them to
the page as bitmaps. That needs no GPU and no WebGL, so it looks the same everywhere. `CpuViewer` (in `viewer/`)
does it with the public Rust API of umbruch. The module is built with WebAssembly SIMD, which every browser has had
since Safari 16.4 (March 2023); an older one shows no preview. Only the part of the pages around the view is painted,
one page after the other, those in view first. The PDF is written only when you click Download, from the layout on
screen. The preview is then not the PDF, so differences between the two painters show up here (`compare.html` lists
them).

`?gpu` paints with Vello GPU through WebGL2 instead (`gpu-viewer.js`, umbruch's `GpuViewer`). It is kept for
comparison and off by default. The deployed site has it; a local build needs
`scripts/build-viewer.sh /path/to/umbruch --features gpu`. It needs a canvas, so it runs on the main thread and typing
stalls during a layout.

If the document has warnings or errors, the toolbar of the preview shows how many, and a click lists them. Without any
there is no button.

The preview scrolls with the editor: every block of the Markdown carries `data-src-line` and `data-src-end` (the
lines it came from), `CpuViewer.query` says where the layout put each one, and the line at the top of the editor
is found in the preview by interpolating between the blocks around it. Scrolling the preview yourself stops it
following until the editor scrolls again. The link button in the preview toolbar turns the sync off and on (it is
remembered). The attributes are `data-` attributes, so they make no PDF destinations the way ids would.

The links of the PDF work in the preview too: a cross-reference or footnote call scrolls to its target, and a
web, mail or phone address opens in a new tab. `CpuViewer.links` returns the rectangles that go into the PDF, and
the page puts a transparent element over each (`page-links.js`).

Its text can be selected, copied, found with the browser's search and read out. The pages are pictures, so this is done
as in pdf.js: `CpuViewer.text` returns every word of a page with its place, and `text-layer.js` puts transparent text
over the picture, spaced to the painted width of each word. What is copied is put together again: a paragraph without
its line breaks and hyphens (also over columns and pages), the cells of a table with tabs between them, code with its
lines, figure captions and footnotes after the text of the page, page numbers not at all. Ctrl+A (⌘A) after a click in
the preview selects the whole document. What does not work:

- a formula is copied as its characters in a row, not as its TeX source (*x*² gives `𝑥2`)
- the text in images, SVG included, and rotated text cannot be selected
- the browser's search finds only the text of the pages near the view, and that of a page comes half a second after
  the last change

With `?gpu` the preview has neither links nor text.

## Phones and other narrow screens

Below 760 px one pane is shown at a time (the Split layout shows the editor), and the sidebar is a
drawer that the menu button slides in. The preview toolbar drops the labels and the zoom buttons. A
pinch with two fingers zooms the preview: while the fingers are down the browser pans natively and the page only
scales the pages around the point between the fingers (drawn by the compositor; the pages are laid out and painted
sharp once when the fingers lift). Safari limits what a page's own code can do to 60 updates a second and the
compositor is not limited, which is why the panning is left to it. Switching between
the Editor and PDF panes opens the new one at the place the other was at.
On touch screens the buttons are larger and inputs use 16 px text, which keeps iOS from zooming into them.
Touch screens also get a plain `<textarea>` as the editor (`plain-editor.js`) instead of CodeMirror, whose own
selection and rendering do not work with the touch handles, "Select all" and the keyboard. The colours are those of a
copy of the text under it, which wraps the same way; if a browser wraps the two differently, the text has no colours.
The page itself is never pinch-zoomed. `?latency` shows the 95th percentile of the time from input to
screen, apart for keystrokes during a layout and the others. `compare.html` compares the
preview with the PDF on the examples.

## Development

- `public/` – the static site, no build step:
  - `markdown.js` – Markdown ([markdown-it](https://github.com/markdown-it/markdown-it)) with `$…$` and
    `$$…$$` math converted to MathML by [Temml](https://temml.org), YAML front matter and the Pandoc
    extensions listed below
  - `structure.js` – the HTML around the text, from the front matter
  - `styles/*.css` – the styles, and `blocks.css` with what they share (theorems, figures, numbered
    equations, cross-references, footnotes)
  - `examples/*/` – an example project for each style
  - `style-library.js` – loads both, in the page and in Node
  - `css-imports.js` – the `@import` in the custom CSS, and the files it names
  - `styles.js` – reads the `@settings` of a style and builds the document's CSS
  - `front-matter.js` – which fields the document has and the style shows, for the sidebar
  - `syntax-help.js` – the reference of the syntax, and where an entry is inserted
  - `css-variables.js` – finds and changes the options in the text of the custom CSS
  - `app.js`, `index.html`, `style.css` – CodeMirror editor, sidebar, the preview
  - `viewer.js`, `viewer-worker.js` – the worker that lays the document out and paints its pages
  - `tiles.js` – which part of a page is painted, around what is in view
  - `page-links.js` – which links go over the pages of the preview, and where
  - `text-layer.js` – the transparent text over the pages, and what is copied from it
  - `gpu-viewer.js` – the same on the GPU, for `?gpu` (off by default)
  - `pipeline.js` – `build(workspace)`, the whole way from `main.md`, the style sheet and the files to the HTML
    document, the same in the page and in the command line
  - `citations.js`, `csl/` – citations and the bibliography with citeproc-js, the default style and locales
  - `umbruch/` – the WebAssembly package (`umbruch_wasm.js`, `umbruch_wasm_bg.wasm`); not in git,
    `scripts/build-viewer.sh` puts it there
- `viewer/` – the Rust crate of that package: umbruch's own browser module plus `CpuViewer`, which paints the preview
- `scripts/umbruch-studio.js` – the [command line](#on-your-computer)
- `scripts/style-previews.js` – paints the pictures of the style chooser
- `umbruch.ref` – the branch, tag or commit of umbruch that the deployed site is built from
- `scripts/build-viewer.sh` – builds `viewer/` against a checkout of umbruch, as the deploy workflow does
- `scripts/fetch-umbruch.sh` – the newest umbruch release instead: enough for the tests and the command line, but
  without the preview

### Running locally

```bash
scripts/build-viewer.sh /path/to/umbruch   # once
scripts/dev.py                     # http://localhost:8888
```

`dev.py` only serves `public/` with the right types for `.wasm` and JavaScript modules. Any static server that
does the same works; opening `index.html` from `file://` does not, because ES modules need http(s).

### Tests

```bash
npm ci && npm test                 # Node 22; needs public/umbruch for the render tests, which are skipped without it
node scripts/update-golden.js      # after a change that is meant to alter the golden corpus; review the diff
```

`test/cli.test.js` builds folders with the command line and compares the HTML with the pipeline's. `test/citations.test.js` covers the citations with `citeproc` from `node_modules` and the locale files of
`test/fixtures/csl/` (the real ones, at the pinned commit), so it needs no network.

`test/golden/*.md` are the corpus: documents of each kind and `regression.md`, which has a labelled
equation, cross-references (one to a missing target), a theorem, a figure and a table with captions, a code
fence, a definition list, a footnote and raw HTML. `test/golden.test.js` renders each and compares the HTML and
the model with the committed `.html` and `.model.json`.

### Deploying

`.github/workflows/deploy.yml` runs tests on pull requests without deploying. On pushes to `main` and manual
runs, it resolves `umbruch.ref`, builds the WebAssembly renderer, tests the app, versions the renderer assets,
and deploys `public/` with Wrangler to Cloudflare Workers Static Assets. The deployment serves the app at
`https://app.umbruch.dev`; the custom domain is declared in `wrangler.toml`, so the first deploy creates its
DNS record and certificate, and later deploys keep them. The Worker's `workers.dev` URL stays available
alongside it. Its daily run checks the deployed renderer-version marker and only rebuilds when `umbruch.ref`
has moved. To change the renderer revision, edit `umbruch.ref`.

Set these repository secrets (Settings → Secrets and variables → Actions) before merging or manually running
a deployment:

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Token created from Cloudflare's **Edit Cloudflare Workers** template, scoped to the target account. Keep it in GitHub Actions secrets, not in the repository. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |

`wrangler.toml` serves the static application from `public/`. PDF rendering remains in the browser through
WebAssembly. GitHub project storage is disabled; the static deployment does not run the old Netlify OAuth function.

## PDF API

`worker/` is a second Worker, a free public service at `https://pdf.umbruch.dev` that turns HTML or Markdown into a PDF.
There are no accounts and no guarantees. (The Studio does not use it: it renders in the browser.)

```sh
curl https://pdf.umbruch.dev/ --data-binary @page.html -o page.pdf
curl "https://pdf.umbruch.dev/markdown?style=article" --data-binary @paper.md -o paper.pdf
# with other files, each under the path that the document names it by
curl https://pdf.umbruch.dev/markdown -F main.md=@paper.md -F assets/refs.bib=@refs.bib -o paper.pdf
```

`/markdown` runs the pipeline of the Studio and takes the files of an exported project: `main.md`, `custom.css`
and the style sheets that it imports, `settings.json` and `assets/`. `?style=` is the `@import` of a style without a `custom.css`. The header `x-umbruch-pages` has the number of pages and
`x-umbruch-log` the warnings.

- **A PDF means that nothing known is missing.** If an image, font, style sheet or bibliography could not be loaded, a
  character has no glyph, a citation, cross-reference or formula was not understood, or the document needs a script,
  the answer is a 422 with all problems as JSON, `{ error, code, retryable, problems: [{ code, severity, message,
  resource }] }`; `worker/src/problems.js` lists the codes. `?strict=false` returns the PDF anyway. Not noticed: text
  that a box with `overflow: hidden` cuts off, a table or formula that is wider than the page, and a `font-family` that is neither
  built in nor loaded, for which another font is used.
- **`?network=off`** loads nothing from the web, so the result depends only on what was sent.

- **Images, fonts and style sheets** with an `https:` address are downloaded and put into the document, because umbruch
  itself loads nothing from the web. JavaScript is not supported, nor
  `@import` in HTML that you send.
- **Limits**: 10 MB for a document with its files; 30 downloads of 5 MB each, 15 MB together and 8 s for each, tried 3 times; 20
  requests a minute for each address.
- **Storage**: documents are not stored. Files are asked for each time; only the fonts and locales that the pipeline
  names by the commit of their repository are in Cloudflare's cache.

`worker.js` has what is specific to Cloudflare. `convert.js`, `resources.js` and `fetcher.js` run in Node as well, for a
container at some point. There, `fetcher.js` needs more than its check of host names, because a public name can point to
a private address.

`.github/workflows/worker.yml` builds `umbruch_wasm` from `umbruch.ref`, runs `test/pdf-engine.test.js` with it (umbruch
reports a loss in words, which `problems.js` has to know) and deploys on pushes to `main`, with the same
secrets as the site. **It needs the Workers Paid plan** to work: the free plan has 10 ms of CPU for a request. With the
paid plan it should also get a CPU limit (`[limits]`, `cpu_ms`), which the free one refuses. The custom domain is declared in `worker/wrangler.toml`.

## License

MIT, see [LICENSE](LICENSE). The CSL locale in `public/csl/locales-en-US.xml` is by the Citation Style Language project
and stays under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
