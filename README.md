# Umbruch Studio

Write Markdown with TeX math, citations and cross-references, and get a typeset PDF, all in the browser:
**[app.umbruch.dev](https://app.umbruch.dev)**. There is no account and nothing to install, and your text is not sent
to a server.

![The editor with the example that a first visit opens, and its page: a two-column article with a figure, equations, a theorem and a table](docs/screenshot.png)

## Why

LaTeX and [Typst](https://typst.app) set good pages from languages of their own. Here the document is HTML and its
design is CSS. What you know from the web carries over, a template is HTML with a style sheet, and the text is Markdown, which
other tools read too. Browsers can print HTML, but they fill a paragraph line by line by default, and have neither
footnotes nor floats that go to the top of a page.

[Umbruch](https://github.com/manuel-rhdt/umbruch), the layout engine behind the Studio, adds what is missing. It is
written in Rust and does its own layout, without a browser engine. The Studio adds what an author needs before the
layout: math, citations, cross-references, theorems and templates. It is meant for articles, reports, lecture notes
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

The command line builds the same project folder with the same code (see [Command line](#command-line)). The design of
the first step is in [docs/pipeline.md](docs/pipeline.md).

## Limits

- The document is stored only in the browser, which may clear it (Safari does after about a week without a visit).
  **Export → Project** saves a copy. There is no collaborative editing.
- It reads TeX math, not LaTeX documents. There is no TikZ; figures are SVG, PNG or JPEG files.
- The built-in fonts cover Latin, Greek, Cyrillic and math, but not CJK, Arabic or emoji.
- Umbruch supports [much of CSS](https://github.com/manuel-rhdt/umbruch/blob/master/docs/features.md), not all of it.
- Exported HTML shows no numbers in cross-references, because browsers lack `target-counter()`.

## Roadmap

- [ ] Edit the template of a document in the Studio
- [ ] Open projects from GitHub and commit changes to them. The code is here
  ([GitHub projects](#github-projects)), but the public site has it switched off, since the sign-in needs a server
  route that is not deployed.
- [x] Templates that bring their own HTML, for example for the title block
- [ ] Fonts for more scripts, loaded when a document needs them
- [ ] Reference numbers in exported HTML

The smaller steps are in the [to-do list of the pipeline](docs/pipeline.md#order-of-work).

## Privacy

The text and the files of a document stay in the browser. The page loads fonts and libraries from Google Fonts,
jsDelivr and cdnjs, and loads more when a document needs them: the citation processor, the language files of a
citation style, a Google font that you choose. Those requests tell the servers what is loaded, not what you write.
Cloudflare hosts the site and counts visits.

## Using it

The page turns the Markdown and the style settings into one HTML document and hands it to umbruch. The
**Generated HTML** switch above the editor shows that generated document (read-only). Raw HTML inside the
Markdown passes through.

The sidebar holds only what belongs to the document. **Style** has the template and its options, and changes the custom
CSS. **Document** has what the text says about itself: the fields of the front matter and the outline. **Input** at its
top says what the source is: Markdown, HTML that is placed in the template, or a complete HTML document that is sent to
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
and the [template](#front-matter-and-templates) decides where and how it is shown:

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
  template.

The **Document** sidebar lists the fields that the template knows. Choose one to go to it, or to add it if the document does
not have it. Fields that nothing uses are listed too, with the name that was probably meant; the page does not show them.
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
  template to put the label on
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

The blocks styled by `templates/blocks.js`: `theorem`, `lemma`, `corollary`, `proposition`, `conjecture`,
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

`templates/blocks.js` also has what keeps any content on the page, for all templates: headings stay with their text,
tables and code of up to seven rows stay whole and longer ones are split with at least four on each page, images fit the
page, and words that are longer than a line are broken. `test/stress.test.js` lays out difficult documents with every
template.

Sections are written with `#` or with `##`. If the title is in the front matter, or if there are several `#`, then `#`
is a section; a single `#` without a title in the front matter is the title of the document, and its sections are `##`.
In the HTML a section is always an `<h2>`. The option **Number the sections** of a template shows the numbers, for three
levels, except for a section with the class `unnumbered`.

## Saving, export and import

The document is saved in the browser's `localStorage`. A tab does not overwrite a newer version that another
tab saved: it says so and offers to download its copy, reload or overwrite. Below the sidebar, **Export** offers:

- **Project (.zip)**: everything, as the folder that the command line reads: `main.md`, `template.html` and
  `style.css` (the template), `custom.css` (the options that were changed, and your rules), `settings.json` and `assets/`. **Import** opens it again and replaces the document.
- **HTML and CSS (.zip)**: the document as umbruch gets it: `index.html`, `style.css` (with the values of the options
  and embedded Google Fonts) and the images it uses. Browsers do not show the numbers of cross-references (see above).
- **Markdown (.md)**: the source alone.

**Import** also reads a single `.md` or `.css` file (into the custom CSS), a `template.html` and the `.json` files of older versions.
The **Generated HTML** switch shows the `index.html` of the export.

### Workspace files

Open the **Files** sidebar tab and choose **Add files…**. Files live under `assets/`. Use **Insert** next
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
the commit. Umbruch Studio uses `main.md` for the Markdown, `template.html` and `style.css` for the
template, and `settings.json` for the name and the custom CSS, which has the options. These are ordinary files you can edit outside Studio.
Typing saves a browser draft. If the project files changed on GitHub, compare the two versions before
opening the GitHub copy or saving the local draft over the version you reviewed.

Projects saved by the earlier GitHub feature can still be opened from `workspace.json`. Use **Open an older JSON
backup** for a custom path. The next Save writes the split files alongside the old backup when you select its folder.

GitHub project storage is currently disabled in the public deployment. The Cloudflare Static Assets deployment
does not include an active OAuth exchange endpoint. Re-enabling it requires a separate Worker route and GitHub
App configuration; it is not part of this hosting migration.

## Front matter and templates

A template sets the look of the whole document, as a LaTeX document class does. It is two files: `template.html` says
where the text and the fields of the front matter go, and `style.css` sets the look and declares the options. A document
has a copy of both, so it does not change when a built-in template does. The Studio does not edit them yet. To change
them, edit the files of an exported project and import it again; your own rules go into the **Custom CSS** instead, which
is applied after the template and stays when you change it.

### template.html

It is the content of `<body>`:

```html
$if(title)$
<header>
<h1 class="title">$title$</h1>
$if(author)$
<p>$for(author)$$author.name$$sep$, $endfor$</p>
$endif$
</header>
$endif$
<main>
$body$
</main>
```

- `$title$` is a field of the front matter as HTML, and `$author.name$` a part of it. `$body$` is the text.
- `$if(x)$ … $elseif(y)$ … $else$ … $endif$` asks whether the document has a field.
- `$toc$` is the table of contents: nested lists of the sections, for which the style sheet writes the numbers and pages.
- `$for(x)$ … $sep$ … $endfor$` goes through a list. Inside, `$x$` is the item, and `$sep$` starts what goes between
  two items. A single value counts as a list of one.
- `$-- text` is a comment, and `$$` a dollar sign. A line that has only `$if…$`, `$for…$` or an end leaves no empty line.

This is a subset of [Pandoc's template language](https://pandoc.org/MANUAL.html#templates) (`public/template.js`). It
cannot run code. Pipes (`$x/uppercase$`) and partials (`$name()$`) are not implemented. A template with an error is
reported in the log, and the page then shows the text alone.

To show a field of your own, name it: with `$if(version)$<p class="version">Version $version$</p>$endif$` in the HTML,
`version: 3` in the front matter appears on the page, and the sidebar lists it.

Both files, and the custom CSS, can use an image of the workspace by its path: `<img src="assets/logo.svg">`,
`url(assets/logo.svg)`.

### Options and custom CSS

Every option of a template is a CSS variable. The **Style** sidebar writes the ones that you change into the custom CSS,
and shows what is there, so it does not matter where you change them:

```css
:root {
  --size: 12pt;
  --columns: 1;
  --numbered: no;
}

/* your own rules */
main h2 { color: #8b1e3f; }
```

Only the last value in a `:root` rule at the top level counts for the sidebar. A value that an option does not offer, such
as `--size: 0.4cm`, works as well, and the sidebar shows it as it is. The lines stay when you choose another template,
and count there if it has the same option. The command line and the PDF API read them from `custom.css`.

A choice of a value, such as a size, a font or a number of columns, needs nothing but `var()`. An option such as
`--numbered: no` decides which rules apply. CSS has style queries for that, `@container style(--numbered: yes)`, which
umbruch does not support yet: the Studio reads these values and puts a class on `<body>` instead. So they can only be set
in `:root`, not for a part of the document, and only as `yes` and `no` (`--page-numbers`: `none`, `left`, `center`,
`right`); anything else is an error in the log.

### style.css

The `/* @settings ... */` comments declare the options that the **Style** sidebar shows, in the format of Obsidian's
[Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin: each comment is a YAML document with a
`name`, an `id`, optionally `collapsed: true`, and a list of `settings`.

```css
/* @settings
name: Body text
id: body
settings:
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 6
    max: 30
    step: 0.5
    format: pt
  - id: link-underline
    title: Underline links
    type: class-toggle
    default: true
*/
body { font-size: var(--size); }
body.link-underline a { text-decoration: underline; }
```

The setting types are `variable-number`, `variable-number-slider`, `variable-select`, `variable-color` and
`variable-text`, which become the custom property `--<id>` (with `format` as the unit), `class-toggle` and
`class-select`, which put a class on `<body>`, and `heading` and `info-text`, which only add text to the sidebar.
In the custom CSS their values are `yes` and `no`, or the class without `<id>-` in front.
The sidebar shows the options that many templates have under **Text and page**, in the same order for each, and the rest
as the options of the template, under the `name` of their comment (`arrange` in `styles.js`).
Compared with Style Settings, numbers may have `min`, `max` and `step`, colours are `#rrggbb` only, and the
other types (`color-gradient`, colour formats, `variable-themed-color`) are not supported. A block or setting
that cannot be read is listed in the sidebar and left out.

The defaults are added after the style sheet as one `:root` block, and the custom CSS follows. In `@page` rules the
studio fills in the values itself, those of the options and of any other variable in a `:root` rule of the custom CSS. To change the pages with a class, use named pages, as the default style sheet does for
the page numbers: `body.page-numbers-right { page: numbered-right; }` with `@page numbered-right { ... }`.

### The templates

**Change…** in the **Style** sidebar shows the templates with the first page of their examples. Choosing one replaces the
HTML and the style sheet and leaves the text and the custom CSS as they are.

**Examples** in the toolbar (on a phone, at the top of the sidebar) opens a finished document for each template, with its template,
CSS and files. It replaces the current document, and asks before it does if that is not an example without changes.

- **Default**: the plain style the studio started with.
- **Letter (DIN 5008)**: the front matter holds the sender (`from`, with `name`, `address`, `phone` and `email`), the
  recipient (`to`, a list of lines, placed in the window of a DL envelope), the place and date (`date`) and the
  `subject`. Fold and punch marks, a return address line.
- **Article (two columns)**: the title block spans the page, the text is set in one to three columns.
- **Report**: a title page (with the abstract as the summary), the sections are numbered
  (optionally each on a new page), and the running header shows the current section or the title.
  A table of contents is an option.

- **Book or thesis**: a title page, the abstract, the table of contents and chapters (the sections of the top level), with
  running headers, page numbers that begin with the text, and figures, equations and theorems numbered by chapter. With
  **Left and right pages** the margins are mirrored and every chapter starts on a right page. There are no parts
  or lists of figures.
- **Slides**: a title slide, then a slide for every section, in 16:9 or 4:3. `---` starts a slide without a title,
  `## Part two {.section}` makes one with nothing but the heading, and what does not fit goes on to the next page. The
  pages are as small as those of LaTeX's beamer, so the font sizes are those of a text. There are no steps within a
  slide.

- **Problem sheet**: numbered exercises, `::: {.exercise title="Pendulum" points=4}`, each with a `::: solution` that one
  option shows or hides, so the sheet and its solutions are one document. The items of a list in an exercise are (a),
  (b), ... The front matter holds the `title`, the `course`, the `author`, the `date` and the day it is `due`. The PDF
  of a sheet without the solutions does not contain them, but **Project** and **HTML** in **Export** do.

- **Blank**: hardly a design, only the page, the font and what all templates share: for a document that gets its look from
  the custom CSS. Its example, a recipe card, is one that none of the other templates could be.

An option for the same thing has the same `id` in every template: `page-size`, `margin-top` (`-bottom`, `-left`,
`-right`), `page-numbers`, `font`, `size`, `line-height`, `align`, `hyphenate`, `indent`, `paragraph-spacing`, `text-color`, `link-color`,
`heading-font`, `title-size`, `numbered` and `accent`. The custom CSS keeps the values that were changed, so they
stay when another template is chosen. The letter has no options for the page, whose measures follow DIN 5008, and
the slides have their own formats. The
templates offer what most documents need, and the **Custom CSS** can change everything else.

To write one, add a file to `public/templates/` that pushes `{ id, name, description, html, css, example }`
(and `exampleCss`, the custom CSS of the example, if it has any) onto `HELIUM_TEMPLATES`, and a `<script>` for it to `index.html`; then run `node scripts/template-previews.js`, which
paints the pictures of the chooser (a test fails when they are out of date). The sidebar adds a missing field with its
value from `example`. Append `root.HELIUM_BLOCKS_CSS` to the CSS to get
the shared blocks; its rules use `:where()`, so any rule of the template overrides them.

### Style groups

A `@settings` block with `use: text-style` stands for a whole range of settings and the CSS rule that applies
them (`public/style-groups.js`), so a template declares the controls of an element once:

```css
/* @settings
name: Block quotes
id: quote
use: text-style
selector: blockquote
except: [indent]
defaults:
  color: '#555555'
settings:          # settings of its own may follow
  - id: quote-bar
    ...
*/
```

The group adds `<prefix>-font`, `-size`, `-weight`, `-style`, `-caps`, `-color`, `-line-height`, `-word-spacing`,
`-letter-spacing`, `-align`, `-hyphens`, `-indent`, `-space-before`, `-space-after`, `-widows` and `-orphans`
(`prefix:` defaults to the block's `id`; `only:` and `except:` choose the keys, `defaults:` the starting values, and
`units:` the unit of `size`, `space-before` and `space-after`, `pt` by default or `em`). Note that umbruch
resolves `em` against the size an element has from its built-in style sheet (h1–h6, `small`) instead of the
parent's, so for headings use `calc(var(--size) * factor)` and not `em` until that is fixed.
After the template's style sheet the page appends `selector { ... }` with the declarations of the settings that
have a value. A font of "Default" and a number or colour that is unset (empty field, or the × next to a colour;
`optional: true` makes any number or colour setting so) write nothing, so the template's own rule for that
property stays in force. The built-in templates do not use it, to keep their options few; `use` is an extension of
the Style Settings format.

### Your own styles

A style of your own is a CSS class. Write its rule by hand in **Custom CSS**, above the editor, and use it in the text
as `::: {.remark}` (a block) or `[text]{.remark}` (a span):

```css
.remark { font-size: 0.9em; color: #336699; }
```

## Fonts

The style sidebar offers the fonts built into umbruch: TeX Gyre Termes (Times-like serif), TeX Gyre Heros
(Helvetica-like sans) and TeX Gyre Cursor (Courier-like mono). Math uses STIX Two Math. The WebAssembly build cannot
read the fonts installed on the computer.

### Google Fonts

The font selects of the templates (`fonts: true` on a `variable-select`) also list the families of
`public/google-fonts.js`: a curated list of text families that have static `.ttf` files in
[google/fonts](https://github.com/google/fonts) (SIL Open Font License). When a compile finds one of them in the
style sheet, the page fetches its regular, bold, italic and bold italic file from jsDelivr
(`cdn.jsdelivr.net/gh/google/fonts`), keeps them in the browser's Cache API and adds them to the document as
`@font-face` rules with `data:` URIs. Only the font file requests leave the machine, but they tell jsDelivr which
families are used. If a file cannot be loaded (offline), the log says so and the generic family at the end of the
font stack is used. The WOFF/WOFF2 files of the Google Fonts CSS API and variable fonts are not usable, because umbruch reads
neither WOFF nor variation axes (it renders a variable font at its default instance), which is why the list is
curated. To add a family, check which `<Prefix>-Regular|Bold|Italic|BoldItalic.ttf` files exist under
`ofl/<family>/` and add a row. `REF` in the file is the commit of google/fonts.

## Scripts without a built-in font

The module does not contain the large Noto fallback fonts, so CJK, emoji and the less common scripts (Arabic,
Indic, ...) are not drawn: the log lists the characters that had no font. Latin, Greek, Cyrillic and math are
covered. A build with those fonts is 32 MB (`scripts/build-viewer.sh /path/to/umbruch --features embedded-fonts`). Loading them on demand is not implemented yet.

## Command line

```bash
npm ci && scripts/fetch-umbruch.sh   # once
node scripts/helium.js my-paper -o my-paper.pdf
node scripts/helium.js my-paper -o my-paper.html
```

The folder is what **Export → Project (.zip)** unpacks to, or any folder laid out the same way: `main.md`
(required), `template.html`, `style.css`, `custom.css` and `settings.json` (without them the template that
`settings.json` names, or the default one), and the files under `assets/` (images, the bibliography, a `.csl` style). It runs the same
`build` as the page (`public/pipeline.js`), so the HTML is the same; the PDF is made from it by the umbruch
package in `public/umbruch`. Problems of the document and the umbruch log go to standard error. citeproc-js and
citation-js come from `node_modules`; the CSL locales of a language other than English are fetched from jsDelivr.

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
preview with the PDF on the template examples.

## Development

- `public/` – the static site, no build step:
  - `markdown.js` – Markdown ([markdown-it](https://github.com/markdown-it/markdown-it)) with `$…$` and
    `$$…$$` math converted to MathML by [Temml](https://temml.org), YAML front matter and the Pandoc
    extensions listed below
  - `templates/blocks.js` – the CSS shared by all templates for those extensions (theorems, figures, numbered
    equations, cross-references, footnotes)
  - `template.js` – the language of `template.html`
  - `front-matter.js` – which fields the document has and the template uses, for the sidebar
  - `styles.js` – reads the `@settings` of a style sheet and builds the document's CSS
  - `syntax-help.js` – the reference of the syntax, and where an entry is inserted
  - `css-variables.js` – finds and changes the options in the text of the custom CSS
  - `default-template.js`, `templates/*.js` – the templates (default, letter, two-column article,
    report), each with an example document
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
- `scripts/helium.js` – the command line, see below
- `scripts/template-previews.js` – paints the pictures of the template chooser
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

`test/golden/*.md` are the corpus: the four template examples and `regression.md`, which has a labelled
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
curl "https://pdf.umbruch.dev/markdown?template=article" --data-binary @paper.md -o paper.pdf
# with other files, each under the path that the document names it by
curl https://pdf.umbruch.dev/markdown -F main.md=@paper.md -F assets/refs.bib=@refs.bib -o paper.pdf
```

`/markdown` runs the pipeline of the Studio and takes the files of an exported project: `main.md`, `template.html`,
`style.css`, `custom.css`, `settings.json` and `assets/`. The header `x-umbruch-pages` has the number of pages and
`x-umbruch-log` the warnings.

- **A PDF means that nothing known is missing.** If an image, font, style sheet or bibliography could not be loaded, a
  character has no glyph, a citation, cross-reference or formula was not understood, or the document needs a script,
  the answer is a 422 with all problems as JSON, `{ error, code, retryable, problems: [{ code, severity, message,
  resource }] }`; `worker/src/problems.js` lists the codes. `?strict=false` returns the PDF anyway. Not noticed: text
  that a box with `overflow: hidden` cuts off, a table or formula that is wider than the page, and a `font-family` that is neither
  built in nor loaded, for which another font is used.
- **`?network=off`** loads nothing from the web, so the result depends only on what was sent.

- **Images, fonts and style sheets** with an `https:` address are downloaded and put into the document, because umbruch
  itself loads nothing from the web. `@import` and JavaScript are not supported.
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
