# Document pipeline

The design of the way from a workspace to the HTML document that umbruch renders, and its to-do list. What is built
is checked under [Order of work](#order-of-work); how to use it is in the [README](../README.md).

The browser editor and a command-line tool build the same workspace with the same code. A workspace is a
file tree with one entry document, initially `main.md`, alongside stylesheets, an HTML shell template, images
and bibliography files. An existing workspace can use the built-in shell and `style.css` as defaults.

The goal is to let an author express what a LaTeX author needs: equations, cross-references and citations,
plus theorem-like environments, figures, tables and footnotes. The Markdown syntax is chosen for what the
JavaScript tooling already supports well, and does not have to match Pandoc exactly.

## Decisions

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

## Authoring syntax

- **Equations:** `$…$` and `$$…$$`, converted by Temml. A `\label{eq:gauss}` inside the math is removed before
  conversion and becomes the equation's id; `\tag` overrides the number. Math macros (`\newcommand`) are
  written at the start of a formula, hold from there on and in the title block, and are passed to Temml's macro
  option. Not built: a `macros` field in the front matter, or macros from a workspace file.
- **Citations:** `[@doe2024, pp. 12–14; @roe2021]`, `@doe2024` and `[-@doe2024]` (implemented, see
  "Citations and bibliographies"). The bibliography is a `.bib` (BibTeX) or CSL JSON file in the workspace,
  since LaTeX authors already have `.bib` files. The style is a CSL file.
- **Cross-references:** ordinary links, `[](#eq-gauss)` or `[Theorem](#thm-main)`. If the link text is empty
  it is filled with the generated label ("Equation 3", "Section 2.1"). The id's prefix (`eq-`, `sec-`,
  `thm-`, `fig-`, `tbl-`, ...) selects the kind. Because citations and cross-references use different
  syntax, no key can be ambiguous. A missing target is reported in the log and shown as `??`. The form
  `@eq-gauss` could be added as sugar, at the cost of that ambiguity.
- **Environments:** `::: {.theorem #thm-main title="Gauss"}` … `:::`, as now.

## Stages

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

## Front matter and templates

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

## Execution and caching

The pipeline runs on the main thread, with a snapshot of the workspace as input (a worker is possible later). Cache each stage by a hash of its inputs, so a body edit does
not reformat an unchanged bibliography.

## Extensibility (later)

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

## Tests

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

## Order of work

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
   - [x] DOIs and web addresses of the bibliography link to their pages, by the option of citeproc-js
   - [x] citations link to their entries in the bibliography, without editing the output of citeproc-js (its hook
     `variableWrapper`; numbers next to a bracket in a citation of several works have no link)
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
   - [ ] math copied from the preview as its TeX source (the text layer has the characters only)
   - [ ] template packages, then plugins (hast document transforms, run in a sandboxed iframe)

## Backlog beyond the three core needs

Numbers computed in the pipeline (`data-number`) so that exported HTML shows them. Appendix numbering,
lists of figures and tables, subfigures and SI units. TikZ and pgfplots have no
equivalent; figures come in as SVG or PNG.
