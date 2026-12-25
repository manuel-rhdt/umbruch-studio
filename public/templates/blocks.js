// The style of the document structure that the Markdown has beyond HTML's own elements (see the top of
// markdown.js): numbered environments, proofs, figures and tables with captions, numbered equations,
// notes, cross-references, footnotes, definition lists and the span classes of Pandoc. Every template
// includes it, after its own rules. All selectors are in :where(), so they have no specificity: a
// template changes any of it with an ordinary rule, wherever that rule is.
//
// Numbered environments share one counter, `theorem`, as in many papers; figures, tables, equations
// and the sections (h2, h3, h4 in <main>) have their own. A cross-reference @kind-name shows the word
// of its kind and the number of its target, using target-counter().
(function (root) {
  // [class, label, numbered, italic body]
  const ENVIRONMENTS = [
    ["theorem", "Theorem", true, true],
    ["lemma", "Lemma", true, true],
    ["corollary", "Corollary", true, true],
    ["proposition", "Proposition", true, true],
    ["conjecture", "Conjecture", true, true],
    ["definition", "Definition", true, false],
    ["example", "Example", true, false],
    ["exercise", "Exercise", true, false],
    ["remark", "Remark", false, false],
  ];
  // [prefix of the id, text before the number]
  const REFERENCES = [
    ["thm", "Theorem"],
    ["lem", "Lemma"],
    ["cor", "Corollary"],
    ["prp", "Proposition"],
    ["cnj", "Conjecture"],
    ["def", "Definition"],
    ["exm", "Example"],
    ["exr", "Exercise"],
  ];
  const head = (cls) => `:where(.${cls}) > :first-child > .head::before`;

  const environments = ENVIRONMENTS.map(([cls, label, numbered, italic]) => {
    const number = numbered ? ` " " counter(theorem)` : "";
    return [
      numbered ? `:where(.${cls}) { counter-increment: theorem; }` : "",
      `${head(cls)} { content: "${label}"${number} ". "; }`,
      `:where(.${cls}) > :first-child > .head[title]::before { content: "${label}"${number} " (" attr(title) "). "; }`,
      italic ? `:where(.${cls}) p, :where(.${cls}) li { font-style: italic; }` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }).join("\n");

  const references = REFERENCES.map(
    ([prefix, label]) => `:where(a.xref-${prefix})::after { content: "${label} " target-counter(attr(href), theorem); }`,
  ).join("\n");

  root.HELIUM_BLOCKS_CSS = `
/* ---------- Blocks: environments, figures, equations, notes, references, footnotes ----------
   (the same in every template; the selectors have no specificity, so the rules above win) */

:where(body) { counter-reset: section subsection subsubsection theorem figure table equation; }
:where(main h2) { counter-increment: section; counter-reset: subsection; }
:where(main h3) { counter-increment: subsection; counter-reset: subsubsection; }
:where(main h4) { counter-increment: subsubsection; }

/* Fenced divs start with an empty span.head, which carries the run-in label. */
:where(.head) { font-weight: bold; font-style: normal; }
:where(.head-only) { margin-bottom: 0.2em; }
:where(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark, .proof) {
  margin: 0.8em 0;
}
${environments}

:where(.proof) > :first-child > .head::before { content: "Proof. "; }
:where(.proof) > :first-child > .head[title]::before { content: "Proof (" attr(title) "). "; }
:where(.proof) > :first-child > .head { font-weight: normal; font-style: italic; }
:where(.proof) > p:last-child::after { content: "\\A0\\A0\\A0\\220E"; }

/* ::: {.figure #fig-name}: the content, then the caption as the last paragraph.
   ::: {.table #tbl-name}: the caption as the first paragraph, then the table. */
:where(.figure) { counter-increment: figure; margin: 1em 0; text-align: center; break-inside: avoid; }
:where(.figure) > p { text-align: center; }
:where(.figure) > p:last-child { font-size: 0.9em; margin-top: 0.4em; }
:where(.figure) > p:last-child::before { content: "Figure " counter(figure) ". "; font-weight: bold; }
:where(.figure) > p:only-child::before { content: none; }
:where(.table) { counter-increment: table; margin: 1em 0; break-inside: avoid; }
:where(.table) > p:first-child { font-size: 0.9em; text-align: center; margin-bottom: 0.4em; }
:where(.table) > p:first-child::before { content: "Table " counter(table) ". "; font-weight: bold; }
:where(.table) table { margin-left: auto; margin-right: auto; }

/* $$ ... $$ {#eq-name}: the number at the right margin */
:where(.equation) {
  counter-increment: equation;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  margin: 0.6em 0;
}
:where(.equation)::before { content: ""; }
:where(.equation)::after { content: "(" counter(equation) ")"; justify-self: end; }

/* ::: note, ::: tip, ::: warning, ::: important */
:where(.note, .tip, .warning, .important) {
  margin: 1em 0;
  padding: 0.5em 0.8em;
  border-left: 2.5pt solid #8a96a8;
  background-color: #f3f5f8;
  break-inside: avoid;
}
:where(.note, .tip, .warning, .important) > :last-child { margin-bottom: 0; }
:where(.note) > :first-child > .head::before { content: "Note. "; }
:where(.tip) > :first-child > .head::before { content: "Tip. "; }
:where(.warning) > :first-child > .head::before { content: "Warning. "; }
:where(.important) > :first-child > .head::before { content: "Important. "; }
:where(.note, .tip, .warning, .important) > :first-child > .head[title]::before { content: attr(title) ". "; }
:where(.tip) { border-left-color: #3f8f5a; background-color: #f0f7f2; }
:where(.warning) { border-left-color: #c47f17; background-color: #fcf5ea; }
:where(.important) { border-left-color: #b83a33; background-color: #fbeeed; }

/* @kind-name: the word and the number; ?? if there is no such id */
:where(a.xref) { color: inherit; text-decoration: none; }
:where(a.xref) .xref-id { display: none; }
${references}
:where(a.xref-fig)::after { content: "Figure " target-counter(attr(href), figure); }
:where(a.xref-tbl)::after { content: "Table " target-counter(attr(href), table); }
:where(a.xref-eq)::after { content: "(" target-counter(attr(href), equation) ")"; }
:where(a.xref-sec)::after { content: "Section " target-counter(attr(href), section); }
:where(a.xref-sec.xref-level-3)::after {
  content: "Section " target-counter(attr(href), section) "." target-counter(attr(href), subsection);
}
:where(a.xref-sec.xref-level-4)::after {
  content: "Section " target-counter(attr(href), section) "." target-counter(attr(href), subsection) "."
    target-counter(attr(href), subsubsection);
}
:where(a.xref-missing)::after { content: "??"; font-weight: bold; }

/* definition lists */
:where(dt) { font-weight: bold; margin-top: 0.4em; }
:where(dd) { margin: 0 0 0.4em 1.5em; }

/* the span classes of Pandoc: [text]{.smallcaps}, {.underline}, {.mark} */
:where(.smallcaps) { font-variant-caps: small-caps; }
:where(.underline) { text-decoration: underline; }
:where(.mark) { background-color: #fff1a8; }

/* the title block (<header>) */
:where(header .authors) { margin: 0.4em 0; }
:where(header .author) { display: inline-block; margin: 0 0.8em; }
:where(header .author .affiliation, header .author .email) { display: block; font-size: 0.85em; }
:where(header .abstract) { margin: 1em 0; }
/* the label runs into the first line, whether a paragraph follows or bare text */
:where(header .abstract-title) { float: left; margin-right: 0.3em; font-weight: bold; }
`;

  // The template.html of a document with a title, an abstract and a text: default and article.
  root.HELIUM_TITLE_BLOCK_HTML = String.raw`$-- The title block. $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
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
$if(abstract)$
<div class="abstract">
<div class="abstract-title">Abstract.</div>
$abstract$
</div>
$endif$
</header>
$endif$
<main>
$body$
</main>
`;
})(typeof self !== "undefined" ? self : globalThis);
