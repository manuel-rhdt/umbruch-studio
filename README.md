# Umbruch Studio

An Overleaf-style editor: write Markdown with TeX math on the left, get a PDF on the right.
[Umbruch](https://github.com/manuel-rhdt/umbruch) runs in the browser as WebAssembly to make the PDF.
By default, no document leaves the machine.

- `public/` – the static site, no build step:
  - `markdown.js` – Markdown ([markdown-it](https://github.com/markdown-it/markdown-it)) with `$…$` and
    `$$…$$` math converted to MathML by [Temml](https://temml.org), YAML front matter and the Pandoc
    extensions listed below
  - `templates/blocks.js` – the CSS shared by all templates for those extensions (theorems, figures, numbered
    equations, cross-references, footnotes)
  - `styles.js` – style templates: reads the `@settings` of a style sheet and builds the document's CSS
  - `default-template.js`, `templates/*.js` – the style templates (default, letter, two-column article,
    report), each with an example document
  - `app.js`, `index.html`, `style.css` – CodeMirror editor, **Style**/**Outline** sidebar, the preview
  - `viewer.js`, `viewer-worker.js` – the worker that lays the document out and paints its pages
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

The page turns the Markdown and the style settings into one HTML document and hands it to umbruch. The
**Generated HTML** switch above the editor shows that generated document (read-only). Raw HTML inside the
Markdown passes through.

**Input** at the top of the Style sidebar says what the source is: Markdown, HTML that is placed in the template, or
a complete HTML document that is sent to Umbruch as it is, with its own CSS. The sidebar holds only what belongs to
the document: the template, its options, and your styles. The settings of the editor itself (its font) are in the
**Aa** menu above the editor and stay in the browser.


## Proposed document pipeline

The browser editor and a command-line tool build the same workspace with the same code. A workspace is a
file tree with one entry document, initially `main.md`, alongside stylesheets, an HTML shell template, images
and bibliography files. An existing workspace can use the built-in shell and `style.css` as defaults.

The goal is to let an author express what a LaTeX author needs: equations, cross-references and citations,
plus theorem-like environments, figures, tables and footnotes. The Markdown syntax is chosen for what the
JavaScript tooling already supports well, and does not have to match Pandoc exactly.

### Decisions

- **One implementation, in JavaScript.** It runs in the browser and under Node in the CLI. A
  second, native frontend is not planned: Temml (math) and citeproc-js (citations) exist only in JavaScript,
  so a native Markdown stage could not produce identical HTML.
- **The reader stays markdown-it**, behind the `{ body_html, model }` boundary below. The pipeline's own
  features (cross-references, citations, label extraction) are all "collect in document order,
  then patch", which a flat token stream with core rules and a shared `env` handles without a tree. Moving
  to unified (mdast/hast) remains possible later without touching the other stages. The trigger is when two
  or more built-in transforms need parent or sibling context that the token stream makes awkward. Nothing in
  the current feature list does. A migration would also have to settle how to ship unified's ESM-only
  packages on a site with no build step (a bundler, a vendored bundle, or an ESM CDN). The same applies to
  the hast parser used by document transforms below.
- **Pandoc is not a runtime dependency.** The author's offline Pandoc pipeline serves as a conformance
  oracle: the test corpus is rendered with both, and differences in citation text, numbering and block
  structure are reviewed. Running Pandoc as WebAssembly was not pursued, on size, per-render cost (not
  measured) and source-position grounds.
- **Out of scope here:** Lua filters, text-mode TeX macro expansion, and umbruch's layout features. Those
  depend on the engine and not on the pipeline.

### Authoring syntax

- **Equations:** `$…$` and `$$…$$`, converted by Temml. A `\label{eq:gauss}` inside the math is removed before
  conversion and becomes the equation's id; `\tag` overrides the number. Math macros (`\newcommand`) come from a
  `macros` field in the front matter or a workspace file and are passed to Temml's macro option. To verify:
  that Temml's macro support covers the commands authors use.
- **Citations:** `[@doe2024, pp. 12–14; @roe2021]`, `@doe2024` and `[-@doe2024]` (implemented, see
  "Citations and bibliographies"). The bibliography is a `.bib` (BibTeX) or CSL JSON file in the workspace,
  since LaTeX authors already have `.bib` files. The style is a CSL file.
- **Cross-references:** ordinary links, `[](#eq-gauss)` or `[Theorem](#thm-main)`. If the link text is empty
  it is filled with the generated label ("Equation 3", "Section 2.1"). The id's prefix (`eq-`, `sec-`,
  `thm-`, `fig-`, `tbl-`, ...) selects the kind. Because citations and cross-references use different
  syntax, no key can be ambiguous. A missing target is reported in the log and shown as `??`. The form
  `@eq-gauss` could be added as sugar, at the cost of that ambiguity.
- **Environments:** `::: {.theorem #thm-main title="Gauss"}` … `:::`, as now.

### Stages

The boundary below is implemented: `HeliumMarkdown.renderBody(source, options)` returns
`{ body_html, model, errors }`, `HeliumMarkdown.assemble({ body_html, model })` returns the HTML document, and
`renderDocument` does both. `model` is `{ meta, ids }`: the parsed front matter and the target index (every id
of the text with the tag of its element). Both are plain data, so they can be sent through `postMessage` or
written as JSON.

```text
Workspace files (main.md, .bib / CSL JSON, CSS, images, shell template)
  |
Markdown + YAML front matter
  |  markdown-it (attributes, containers, footnotes, definition lists, math, citation rule)
  +-> front matter -> normalize -> model
  v
block structure with source lines
  |  structure pass: ids, labels, target index
  |  citation pass: citeproc-js in document order
  v
{ body_html, model }
  |  shell template renders <header> and <main>
  v
full HTML -----------------------> HTML export
  |  umbruch with resolved styles and assets
  v
PDF or preview
```

1. **Normalize front matter.** Parse the YAML, merge workspace defaults beneath it, and prepare the template
   variables (see "Front matter and templates"). The model holds document data and the template decides
   how to present it. Fields that contain Markdown are rendered by the same pipeline before they reach the
   template, and they take part in citation order, since the abstract precedes the body.
2. **Structure pass.** Extract equation labels, assign ids and build the target index. These are core rules
   over the token stream. Figures and theorem blocks need no grouping, since the container syntax already
   delimits them. Numbers and the text of cross-references stay in CSS counters and `target-counter()`, so they
   exist in the PDF; HTML export is not a focus for now (browsers do not implement `target-counter()`, to my
   knowledge, so exported HTML shows no reference text). Moving the numbers into the pipeline later means
   writing them as `data-number` attributes that the style sheets read with `attr()`, which changes every style
   sheet that uses counters. Source line ranges are preserved for diagnostics and scroll sync.
3. **Citations.** Format citations and the bibliography with citeproc-js in document order. Order follows the
   position of a reference, not the position of its footnote definition, because definitions may be placed at
   the end. The HTML that citeproc produces is inserted into the token stream as inline HTML. Unknown keys
   and missing files go to the log with a file and line.
4. **Assemble.** Render the shell template with the body HTML and the prepared variables. The template
   places the body and lays out its own title block. The template language is a subset of Pandoc's (see
   below), which has no code execution and does no escaping of its own. Partials are read synchronously
   from the preloaded workspace.
5. **Resolve resources and render.** Resolve relative paths from the file that declares them: an image is
   relative to its Markdown file, a CSS `url(...)` to its stylesheet. Load the base stylesheet first, then the
   front-matter `css` entries in order, then the settings block. The current `render(html)` takes only `data:`
   URIs, so the interim adapter embeds assets, cached by content hash, and maps CSS diagnostics back to
   their files. The target is for umbruch's `render` to accept a virtual file map, which makes the render
   input and the export bundle the same thing and removes the adapter. The Files sidebar shows the same
   resolved paths the build uses and flags any reference that does not resolve (an image, a stylesheet, a
   `url(...)`, the bibliography, the shell template), so the rule is visible in the editor. HTML export keeps
   linked stylesheets and packages the referenced files in a bundle.

### Front matter and templates

**Front matter.** Parse it with a YAML 1.2 core-schema parser, so that `no` is not a boolean and dates stay
as the strings the author wrote; check the chosen parser's defaults. Every field reaches the template, not
only the normalized ones. String values are inline Markdown, so math in a title works
(`title: On $\int e^{-x^2}\,dx$`); `|` block scalars and `abstract` are block Markdown. A workspace-level
`helium.yaml` (name tentative) supplies defaults such as `bibliography`, `csl`, `css`, `lang` and `macros`,
merged beneath the document's front matter, as with a Pandoc defaults file. YAML errors are reported with a
file and line.

**Template variables.** The variables are prepared as HTML: plain strings are HTML-escaped and Markdown
fields are rendered. Lists and maps keep their structure, so `$for(author)$` and `$author.name$` work. As far
as I know the template language cannot enumerate unknown keys, so the current behavior of turning any other
field into `<div class="field">` is replaced by an explicit `fields` list of key and HTML pairs. To verify
against the Pandoc manual. A field that is not prepared this way would be inserted unescaped, so the
preparation step has tests.

**Plain-text title.** A title can contain math or emphasis, but `<title>` needs plain text. Besides `title`
(rendered HTML, for `<h1>`), the variables include `pagetitle`, the same text with markup removed (math as
its TeX source), following Pandoc's variable of that name. It is HTML-escaped like any other string.

**Default header partial.** The Studio provides a built-in partial that renders the default title block
(title, subtitle, authors, date, abstract). A template includes it as is, or writes its own block from the
variables. This keeps a small template short without limiting a template that wants a different layout.

**Template language.** A subset of Pandoc's: `$var$`, dotted paths, `if`/`elseif`/`else`, `for` with a
separator, partials, comments, the `$$` escape and a few pipes. Existing Pandoc HTML templates that stay
within the subset work in both the Studio and the author's offline pipeline. Authors choose their
template, and the language has no way to run code, so imported templates need no sandbox, unlike plugins.
Implementation: check npm for a maintained JavaScript implementation. If there is none, write the subset;
my estimate is a few hundred lines, to be checked against the manual. If that grows beyond the estimate,
the fallback is LiquidJS. MiniJinja was proposed earlier to share a Rust engine with a native CLI, and with a
single JavaScript implementation that reason is gone.

### Execution and caching

The pipeline runs on the main thread, with a snapshot of the workspace as input (a worker is possible later). Cache each stage by a hash of its inputs, so a body edit does
not reformat an unchanged bibliography.

### Extensibility (later)

A **template package** is a directory with a manifest that bundles the CSS and `@settings`, the shell
template, optional plugins and an example. It replaces today's CSS-only templates, and the name avoids
confusion with the HTML shell.

There are three kinds of extension, and a tree is needed only for the second. **Syntax plugins** are
markdown-it rules. **Document transforms** are JavaScript functions over a hast tree: `body_html` is parsed
into hast, the transforms run in the order listed in the workspace, and the result is serialized again. hast
is a documented, familiar model with `unist-util-visit`-style access, it works in the Node CLI where no DOM
exists, and a Worker has no `DOMParser` either. The `data-src-line` attributes carry source positions
through. Transforms run after the structure pass, so they can read the generated numbers. **Templates** are
the shell. This keeps the Markdown reader unchanged even when plugins are accepted.

User code from a shared project runs in a sandboxed iframe with an opaque origin (a Worker shares the
page's origin and could read its storage), behind an explicit trust prompt. hast is plain JSON, so it
should cross the iframe boundary over `postMessage` without custom serialization. That is untested. The
plugin interface is designed after the boundary exists, not before.

### Tests

- A golden-file corpus: the regression document (figure reference, math, code fence, CSL and Markdown
  footnotes), a long document, and the template examples.
- The Pandoc oracle diff described above.
- The browser and the CLI produce identical assembled HTML from the same workspace.
- Latency, measured with `?latency` on the long document before and after each stage change.
- A workspace acceptance test with two parts. The first exercises the file rules: an existing article
  with a custom template, a print stylesheet and an image from a subfolder, exported to both HTML and PDF,
  with a deliberately missing reference that must be flagged. The second exercises the risky stages: a
  document with citations from a `.bib` file, labelled equations and cross-references, timed with
  `?latency`, with the numbers and citation text compared against the Pandoc oracle.

### Order of work

This is the to-do list. A box is checked when the code and its tests are on the branch; unchecked items
are the plan, and the sections above say what each one means. The next unchecked item is the one to do.
The goal for now is a complete prototype; performance work comes last.

1. **The boundary and the corpus**
   - [x] `renderBody(source) → { body_html, model, errors }` and `assemble({ body_html, model })` in
     `public/markdown.js`; `renderDocument` is the two in one, with unchanged output
   - [x] the model is plain data that survives JSON (YAML dates become strings)
   - [x] golden corpus `test/golden/` (the four template examples and a regression document), compared
     byte for byte by `test/golden.test.js`; `node scripts/update-golden.js` rewrites it for a deliberate change
2. **Equations, cross-references and citations**
   - [x] `\label{eq:gauss}` inside display math becomes the equation's id, as `$$ … $$ {#eq-gauss}` does; the
     first label names the equation and all are removed from the TeX (row labels in `aligned` are not supported)
   - [x] link-form cross-references: `[](#eq-gauss)` is the same reference as `@eq-gauss`; a link with text
     stays a link
   - [x] citations `[@key, p. 3]`, `@key`, `[-@key]` and a bibliography from a CSL JSON file with citeproc-js,
     in document order, with CSL styles and locales (`public/citations.js`, glue in `markdown.js`)
   - [x] a `.bib` (BibTeX) file as the bibliography, converted to CSL JSON by citation-js
   - [x] citations in the abstract (formatted in document order, before the body; the HTML is in `model.rendered.abstract`); other front matter fields do not take citations
   - [x] a golden document with citations (`test/golden/citations.md`; the golden helper prepares them, which is async)
3. **One pipeline for the page and the command line**
   - [x] `public/pipeline.js`: `build(workspace) → { html, css, errors }`, the page's `buildOutput` moved out of `app.js`
   - [x] the page uses it
   - [x] the Node CLI `scripts/helium.js` builds a workspace folder to HTML or PDF with the same function
   - [x] a test that the CLI and the pipeline give the same HTML for the corpus (`test/cli.test.js`)
4. **Front matter and the shell**
   - [x] YAML 1.2 core schema (a date stays the text that was written), inline Markdown in strings (math in titles)
   - [x] every front matter field reaches the template (`markdown.templateVariables`: HTML strings, lists and maps keep their shape, plus `fields`, `pagetitle`, `body`)
   - [x] the plain-text title for `<title>` (math as its TeX source); as the template variable `pagetitle` it comes with the template
   - [x] defaults beneath the front matter: `defaults: assets/defaults.yaml` (or a list; the first file wins) names YAML files whose fields a document's own front matter replaces (a workspace-wide `helium.yaml` was dropped, since the page files live under `assets/`)
   - [x] the Pandoc template subset (`public/template.js`: variables, `if`/`elseif`/`else`, `for`/`sep`, partials, comments, `$$`), the built-in `header` partial, `template: assets/shell.html` in the front matter (a template that fails falls back to the default shell and reports why)
5. **Resources**
   - [x] the Files sidebar lists references that do not resolve (images, the bibliography, `css:`, `template:`, `defaults:`), from `build`'s `references`; a missing image is also an error in the log
   - [x] `css:` entries in the front matter, appended after the base style sheet in order; a relative `url(...)` is read from the sheet's folder and embedded (`build` also returns `references`: every file the document names, with whether the workspace has it)
6. [x] **The workspace acceptance test** (`test/acceptance.test.js`, both parts, HTML and PDF) described under Tests
7. **Later**
   - [ ] citeproc-js vendored into `public/` instead of loaded from jsDelivr (see "Citations and bibliographies")
   - [ ] a virtual file map in umbruch's `render` (a change in the umbruch repository), replacing the `data:` URI adapter
   - [ ] performance: cache each stage by input hash (citations first); a worker only if the measured main-thread time needs it
   - [ ] template packages, then plugins (hast document transforms, run in a sandboxed iframe)

### Backlog beyond the three core needs

Numbers computed in the pipeline (`data-number`) so that exported HTML shows them. Appendix numbering,
lists of figures and tables, subfigures and SI units. TikZ and pgfplots have no
equivalent; figures come in as SVG or PNG.

## How umbruch runs

`umbruch_wasm` (in the umbruch repository) wraps the layout engine and PDF writer: `render(html)` returns the PDF
bytes and the warnings. The fonts are built into the module, and the browser build has no file system and no
system fonts, so the output is the same on every machine and only `data:` URIs load (images, `@font-face`).
The page runs it in a Web Worker, so typing does not stall while a long document is laid out. The worker loads the
module on the first compile (about 14 MB, 6 MB compressed; the browser caches it), and is replaced if the engine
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

## Phones and other narrow screens

Below 760 px one pane is shown at a time (the Split layout shows the editor), and the Style/Outline sidebar is a
drawer that the menu button slides in. The preview toolbar drops the labels and the zoom buttons. A
pinch with two fingers zooms the preview: while the fingers are down the browser pans natively and the page only
scales the pages around the point between the fingers (drawn by the compositor; the pages are laid out and painted
sharp once when the fingers lift). Safari limits what a page's own code can do to 60 updates a second and the
compositor is not limited, which is why the panning is left to it. Switching between
the Editor and PDF panes opens the new one at the place the other was at.
On touch screens the buttons are larger and inputs use 16 px text, which keeps iOS from zooming into them.
Touch screens also get a plain `<textarea>` as the editor (`plain-editor.js`, without highlighting) instead of
CodeMirror, whose own selection and rendering do not work with the touch handles, "Select all" and the keyboard.
The page itself is never pinch-zoomed. `?latency` shows the 95th percentile of the time from input to
screen, apart for keystrokes during a layout and the others. `compare.html` compares the
preview with the PDF on the template examples.

## Scripts without a built-in font

The module does not contain the large Noto fallback fonts, so CJK, emoji and the less common scripts (Arabic,
Indic, ...) are not drawn: the log lists the characters that had no font. Latin, Greek, Cyrillic and math are
covered. A build with those fonts is 32 MB (`scripts/build-viewer.sh /path/to/umbruch --features embedded-fonts`). Loading them on demand is not implemented yet.

## Saving, export and import

The document is saved in the browser's `localStorage`. A tab does not overwrite a newer version that another
tab saved: it says so and offers to download its copy, reload or overwrite. Below the sidebar, **Export** offers:

- **Project (.zip)**: everything, as the folder that the command line reads: `main.md`, `style.css` (the template),
  `custom.css`, `settings.json` (the options) and `assets/`. **Import** opens it again and replaces the document.
- **HTML and CSS (.zip)**: the document as umbruch gets it: `index.html`, `style.css` (with the values of the options
  and embedded Google Fonts) and the images it uses. Browsers do not show the numbers of cross-references (see above).
- **Markdown (.md)**: the source alone.

**Import** also reads a single `.md` or `.css` file (into the custom CSS) and the `.json` files of older versions.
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

### Shell templates, defaults and extra style sheets

Three front matter keys name files of the workspace (all under `assets/`; a file that is missing is reported in
the log and listed in the Files panel under "Referenced by the document but not in the workspace").

- `template: assets/shell.html` replaces the HTML around the text. The template language is a subset of
  Pandoc's (`public/template.js`): `$var$`, `${var}`, `$author.name$`, `$if(x)$ … $elseif(y)$ … $else$ … $endif$`,
  `$for(x)$ … $sep$ … $endfor$`, partials `$name()$`, `$-- comments`, and `$$` for a dollar sign. A control
  directive alone on its line takes the line with it. Not implemented: pipes (`$x/uppercase$`) and
  `$x:partial()$`. A partial is `name.html` in the folder of the template; `$header()$` (the title block, as
  without a template) is built in unless that folder has a `header.html`. The default shell is
  `$header()$<main>\n$body$</main>\n`.
- The variables are HTML: strings are inline Markdown (so math works in a title), `abstract` is block Markdown,
  lists and maps keep their shape. Every field of the front matter is a variable under its own name, and these
  are set by Umbruch Studio: `body`, `pagetitle` (the title as plain text, escaped), `author` (always a list of maps),
  `fields` (a list of `{key, html}` for the fields the default title block shows beneath the date), `lang`.
  The template inserts values as they are and does no escaping of its own.
- `defaults: assets/defaults.yaml` (or a list of files, the first winning) holds fields that stand beneath the
  front matter, for example `bibliography`, `csl`, `css`, `lang`, `template`. A field of the document replaces
  the field of the same name as a whole.
- `css: [assets/print.css]` appends style sheets after the template's own, in order. A relative `url(...)` is
  read from the folder of the sheet and an image of the workspace is embedded.

### Citations and bibliographies

Add your references as a **BibTeX** (`.bib`) file, or export **CSL JSON** from your reference manager, using
the **Files** sidebar. Put its workspace path in the front matter of `main.md`.

```markdown
---
bibliography: assets/references.bib   # or assets/references.json
---

See [@doe2024, pp. 12–14; @roe2021]. As @doe2024 shows, [-@roe2021] ...
```

The citation key is the key of the BibTeX entry or the `id` of the CSL JSON entry. BibTeX is converted to CSL
JSON by [citation-js](https://citation.js.org/), which turns LaTeX accents and simple math into Unicode
(`M{\"u}ller` is Müller, `$\alpha$` is α) and `10--20` into a page range. `[@a; @b, pp. 3–4]` is a parenthetical citation (a
locator is `p.` or `pp.` and digits, or just digits), `@a` a narrative one in an in-text style ("Doe (2024)"), and
`[-@a]` leaves out the author. In a note style, citations become notes that are numbered together with the
Markdown footnotes. A bracketed citation with a key that is not in the bibliography stays as written and is
named in the log; a narrative `@word` that is not a key is ordinary text, and so are citations inside code,
links and `\[`. A key of the bibliography wins over a cross-reference such as `@thm:doe`.

The bibliography is added at the end of the document, headed "References" (in the language of `lang`;
`reference-section-title` changes it). The default is a simple author–date style (`public/csl/author-date.csl`).
For a journal's or publisher's style, add an independent `.csl` file from the
[CSL style repository](https://www.zotero.org/styles) to **Files** and set `csl: assets/your-style.csl`. Set
`lang` to a language tag such as `fr-CA`, `cy` or `pt-BR` for localized terms; a style's `default-locale`
takes precedence, an unlisted dialect falls back to the language's primary one, and a language without a
locale uses US English. Missing files and unknown keys appear in the compile log.

[citeproc-js](https://citeproc-js.readthedocs.io/) is loaded when a document first has a `bibliography`, as an
ES module from jsDelivr at the pinned version 2.4.63, and so is citation-js (0.9.0) for a `.bib` file. A module import cannot carry an integrity hash, so this
runs code from that CDN; vendoring it into `public/` is on the to-do list. The locale files are fetched from
jsDelivr as well, at a pinned commit of the CSL locales repository, only for the languages the document and the
style need, so those requests tell jsDelivr which languages are used. `public/csl/locales-en-US.xml` and
`locales.json` are kept locally. The
[CSL locales](https://github.com/citation-style-language/locales/tree/1d8cae8dcf374f0afc637d4b2085ccba99efde97)
are by the [Citation Style Language project](https://citationstyles.org/) and its contributors and are
distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Text that the style
produces is filtered: only formatting elements and `https` links are kept, so a reference cannot bring other
elements or attributes into the document.

### GitHub projects

When the GitHub App integration is enabled, choose **Open from GitHub**, sign in, and select an installed
repository and branch. Use **Open project** to load that project on any device, or **Use current document**
to start a project in an unused location. The project lives in the repository root or the folder you enter.
The branch needs an initial commit, such as a README added when creating the repository.

Click **Save** or press **Ctrl/⌘ + S** to commit changed project files together. The status shows a link to
the commit. Umbruch Studio uses `main.md` for the Markdown, `style.css` for the stylesheet, and
`settings.json` for the name and style settings. These are ordinary files you can edit outside Studio.
Typing saves a browser draft. If the project files changed on GitHub, compare the two versions before
opening the GitHub copy or saving the local draft over the version you reviewed.

Projects saved by the earlier GitHub feature can still be opened from `workspace.json`. Use **Open an older JSON
backup** for a custom path. The next Save writes the split files alongside the old backup when you select its folder.

GitHub project storage is currently disabled in the public deployment. The Cloudflare Static Assets deployment
does not include an active OAuth exchange endpoint. Re-enabling it requires a separate Worker route and GitHub
App configuration; it is not part of this hosting migration.

## Style templates

A template sets the look of the whole document and brings its options, as a LaTeX document class does. It is one style
sheet, which the Studio does not edit: what you add goes into the **Custom CSS**, which is applied after it and stays
when you change the template. Its `/* @settings ... */` comments declare the options that the **Style** sidebar shows,
in the format of Obsidian's [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin: each comment
is a YAML document with a `name`, an `id`, optionally `collapsed: true`, and a list of `settings`. Custom CSS may
declare settings in the same way; they appear under **Your styles**.

CSS covers the page, the fonts, numbering, running headers, floats and columns. What it cannot do is change the HTML: the
order and grouping of the title block, or text that is computed from the content. That is the part of a document class
that the shell template (`template:` in the front matter, see above) covers, and a template cannot bring its own yet.

```css
/* @settings
name: Body text
id: body
settings:
  - id: body-size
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
body { font-size: var(--body-size); }
body.link-underline a { text-decoration: underline; }
```

The setting types are `variable-number`, `variable-number-slider`, `variable-select`, `variable-color` and
`variable-text`, which become the custom property `--<id>` (with `format` as the unit), `class-toggle` and
`class-select`, which put a class on `<body>`, and `heading` and `info-text`, which only add text to the sidebar.
Compared with Style Settings, numbers may have `min`, `max` and `step`, colours are `#rrggbb` only, and the
other types (`color-gradient`, colour formats, `variable-themed-color`) are not supported. A block or setting
that cannot be read is listed in the sidebar and left out.

The values are added after the style sheet as one `:root` block. umbruch does not resolve `var()` in `@page`
rules, so there the studio fills in the values of the settings itself (other custom properties are not
available in `@page`). To change the pages with a class, use named pages, as the default style sheet does for
the page numbers: `body.page-numbers-right { page: numbered-right; }` with `@page numbered-right { ... }`.

### The templates

**Change…** in the Style sidebar shows the templates with the first page of their examples. Choosing one replaces the
style sheet and leaves the text, your styles and the custom CSS as they are; the **Example** button in the toolbar loads
the example of the current template.

- **Default**: the plain style the studio started with.
- **Letter (DIN 5008)**: the sender (name, address, contact) is set in the sidebar; the front matter holds the
  recipient (`to`, placed in the window of a DL envelope), the place and date (`date`) and the `subject`.
  Fold and punch marks, a return address line.
- **Article (two columns)**: the front matter spans the page, the text is set in one to three columns.
- **Report**: the front matter becomes a title page (the abstract as the summary), the sections are numbered
  (optionally each on a new page), with a running header from the sidebar.

To write one, add a file to `public/templates/` that pushes `{ id, name, description, css, example }`
onto `HELIUM_TEMPLATES`, and a `<script>` for it to `index.html`; then run `node scripts/template-previews.js`, which
paints the pictures of the chooser (a test fails when they are out of date). Append `root.HELIUM_BLOCKS_CSS` to the CSS to get
the shared blocks; its rules use `:where()`, so any rule of the template overrides them.

### Document structure

A document may begin with YAML front matter between two lines `---`. It becomes `<header>`, the text
`<main>`, so that a template can treat the title block on its own (a title page, a title above the columns):

```yaml
---
title: On Gaussian integrals        # <h1 class="title">
subtitle: A short note              # <p class="subtitle">
author:                             # <div class="authors"> with <span class="author">
  - name: Ada Example               #   <span class="name">
    affiliation: University of Examples
    email: ada@example.org
date: 28 November 2026              # <p class="date">
abstract: |                         # <div class="abstract">, block Markdown, last in the header
  We compute ...
lang: en                            # <html lang>, for hyphenation; not shown
to: |                               # any other field: <div class="to">, one line per line
  Erika Mustermann
  Musterstraße 12
---
```

A document without front matter has only `<main>`. Errors in the YAML appear in the log.

### Markdown extensions

Besides math, the Markdown follows [Pandoc](https://pandoc.org/MANUAL.html) and
[Quarto](https://quarto.org/docs/authoring/cross-references.html) where they have a syntax for something:

- attributes: `## Intro {#sec-intro .unnumbered}`, `[link](url){target=_blank}`, and spans `[text]{.smallcaps}`
- fenced divs: `::: {.theorem #thm-main title="Gauss"}` … `:::` become `<div>` with that id, class and
  attributes; the first paragraph starts with an empty `<span class="head">` (carrying the title) for the
  template to put the label on
- labelled equations: `$$ … $$ {#eq-gauss}` becomes `<div class="equation" id="eq-gauss">`
  (or `\label{eq:gauss}` inside the math, as in LaTeX; an explicit `{#…}` wins). The id is kept as written, and
  `@eq:gauss` and `@eq-gauss` both refer to it
- cross-references: `@sec-intro`, `@eq-gauss`, `@fig-…`, `@tbl-…`, `@thm-…`, `@lem-…`, `@cor-…`, `@prp-…`,
  `@cnj-…`, `@def-…`, `@exm-…`, `@exr-…` become `<a class="xref xref-sec" href="#sec-intro">`; the text
  ("Section 2.1", "(3)", "Theorem 1") is generated by the style sheet with `target-counter()`, and a missing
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
`definition`, `example`, `exercise` (numbered with one shared counter), `remark`, `proof` (with ∎), `figure`
(the last paragraph is the caption), `table` (the first paragraph is the caption), `note`, `tip`, `warning`,
`important`, and the spans `smallcaps`, `underline`, `mark`. Sections are numbered by `h2`–`h4` in `<main>`;
the templates decide whether to show the numbers.

## Fonts

The style sidebar offers the fonts built into umbruch: TeX Gyre Termes (Times-like serif), TeX Gyre Heros
(Helvetica-like sans) and TeX Gyre Cursor (Courier-like mono). Math uses STIX Two Math. To offer more fonts,
the engine would have to be given font data (the WebAssembly build cannot read installed fonts); add them to
the font options of `public/default-template.js` once it can.

## Umbruch's limits

Umbruch does not implement all of HTML and CSS, so some things do not render as they would in a browser:
the page is always A4, and there is no letter spacing, `text-transform`, `:has()`, or `string-set`
(so no running headers taken from the text). Native footnote placement inside tables and columns is
an [umbruch limitation](https://github.com/manuel-rhdt/umbruch/blob/master/docs/pagination.md#footnotes).

## Running locally

```bash
scripts/build-viewer.sh /path/to/umbruch   # once
scripts/dev.py                     # http://localhost:8888
```

`dev.py` only serves `public/` with the right types for `.wasm` and JavaScript modules. Any static server that
does the same works; opening `index.html` from `file://` does not, because ES modules need http(s).

## Command line

```bash
npm ci && scripts/fetch-umbruch.sh   # once
node scripts/helium.js my-paper -o my-paper.pdf
node scripts/helium.js my-paper -o my-paper.html
```

The folder is what **Export → Project (.zip)** unpacks to, or any folder laid out the same way: `main.md`
(required), `style.css`, `custom.css` and `settings.json` (without them the built-in default style, or the template that
`settings.json` names), and the files under `assets/` (images, the bibliography, a `.csl` style). It runs the same
`build` as the page (`public/pipeline.js`), so the HTML is the same; the PDF is made from it by the umbruch
package in `public/umbruch`. Problems of the document and the umbruch log go to standard error. citeproc-js and
citation-js come from `node_modules`; the CSL locales of a language other than English are fetched from jsDelivr.

## Tests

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

## Deploying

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

`worker/` is a second Worker, the PDF API at `https://pdf.umbruch.dev`: `POST` an HTML document, get
`application/pdf` back (or 422 with the engine's error as JSON). A plain Worker has only 10 ms of CPU per
request on the Workers Free plan, so the front door in `worker/src/worker.js` forwards every request to a
Durable Object that holds the WebAssembly engine and gets 30 s of CPU. `.github/workflows/worker.yml` builds
`umbruch_wasm` from `umbruch.ref` and deploys `worker/` with Wrangler on pushes to `main` that touch
`worker/`, `umbruch.ref` or the workflow, and on manual runs; it uses the same repository secrets as the site
deployment. The custom domain is declared in `worker/wrangler.toml`.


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
`units:` the unit of `size`, `space-before` and `space-after`, `pt` by default or `em`). The document defaults
(the "Document defaults" section: body font, size, line height, colour, alignment, hyphenation, paragraph spacing
and link colour) set the root, in pt; everything inside it is relative to that, so changing the size scales the
headings (`h1-scale`, ... are factors of the body size), code, quotes and environments (em). Note that umbruch
resolves `em` against the size an element has from its built-in style sheet (h1–h6, `small`) instead of the
parent's, so the headings use `calc(var(--body-size) * factor)` and not `em` until that is fixed.
After the template's style sheet the page appends `selector { ... }` with the declarations of the settings that
have a value. A font of "Default" and a number or colour that is unset (empty field, or the × next to a colour;
`optional: true` makes any number or colour setting so) write nothing, so the template's own rule for that
property stays in force. The default template uses it for body text, headings, code, block quotes and the
theorem-like environments; `use` is an extension of the Style Settings format.

### Your own styles

The **Add style** form at the bottom of the Style sidebar makes a style: a CSS class that you apply as
`::: {.note-style}` (a block) or `[text]{.note-style}` (a span). A new style overrides nothing; **+ Add a property…**
picks the properties it sets (font, size, colour, spacing, hyphenation, ...), and everything else is inherited
from where the text is, so from the document defaults. The class is made from the name; if the style sheet
already uses it (the built-in `note`, `theorem`, ...) the class gets a `-style` suffix, and the sidebar shows the
one to use. The properties of a style are `em`-sized, so it follows the document's size.

A style is a `use: text-style` block marked `custom: true` in the custom CSS
(`public/custom-styles.js`), with `only:` the list of its properties. That is also how a
template declares an environment of its own: write the block by hand without `custom: true`, and the sidebar
shows its controls but never rewrites it. Older documents have their styles in the template; they are moved to the
custom CSS when the document is opened.

## Google Fonts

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
`ofl/<family>/` and add a row. `REF` in the file can pin google/fonts to a commit.
