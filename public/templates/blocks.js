// The style of the document structure that the Markdown has beyond HTML's own elements (see the top of
// markdown.js): numbered environments, proofs, figures and tables with captions, numbered equations,
// notes, cross-references, footnotes, definition lists and the span classes of Pandoc; and what keeps any
// content on the page (test/stress.test.js tries it with every template). Every template
// includes it, after its own rules. All selectors are in :where(), so they have no specificity: a
// template changes any of it with an ordinary rule, wherever that rule is.
//
// Numbered environments share one counter, `theorem`, as in many papers; figures, tables, equations
// and the sections (h2, h3, h4 in <main>) have their own. A cross-reference @kind-name shows the word
// of its kind and the number of its target, using target-counter().
(function (root) {
  // The words that the style sheet writes, as custom properties (--word-theorem), so that the custom CSS can
  // change them: `body { --word-figure: "Fig."; }`. Languages that are not here get the English words. The
  // mathematical ones follow the LaTeX packages cleveref, translator and babel.
  const WORDS = "theorem lemma corollary proposition conjecture definition example exercise remark proof figure table section abstract summary note tip warning important solution due points point chapter contents appendix".split(" ");
  const LANGUAGES = {
    en: "Theorem Lemma Corollary Proposition Conjecture Definition Example Exercise Remark Proof Figure Table Section Abstract Summary Note Tip Warning Important Solution Due points point Chapter Contents Appendix",
    de: "Satz Lemma Korollar Proposition Vermutung Definition Beispiel Aufgabe Bemerkung Beweis Abbildung Tabelle Abschnitt Zusammenfassung Zusammenfassung Hinweis Tipp Warnung Wichtig Lösung Abgabe Punkte Punkt Kapitel Inhalt Anhang",
    fr: "Théorème Lemme Corollaire Proposition Conjecture Définition Exemple Exercice Remarque Démonstration Figure Tableau Section Résumé Résumé Note Astuce Attention Important Solution Échéance points point Chapitre Sommaire Annexe",
    es: "Teorema Lema Corolario Proposición Conjetura Definición Ejemplo Ejercicio Observación Demostración Figura Tabla Sección Resumen Resumen Nota Consejo Advertencia Importante Solución Entrega puntos punto Capítulo Índice Apéndice",
    it: "Teorema Lemma Corollario Proposizione Congettura Definizione Esempio Esercizio Osservazione Dimostrazione Figura Tabella Sezione Sommario Sommario Nota Suggerimento Attenzione Importante Soluzione Consegna punti punto Capitolo Indice Appendice",
    nl: "Stelling Lemma Gevolg Propositie Vermoeden Definitie Voorbeeld Opgave Opmerking Bewijs Figuur Tabel Paragraaf Samenvatting Samenvatting Noot Tip Waarschuwing Belangrijk Oplossing Inleveren punten punt Hoofdstuk Inhoud Bijlage",
    pt: "Teorema Lema Corolário Proposição Conjectura Definição Exemplo Exercício Observação Demonstração Figura Tabela Seção Resumo Resumo Nota Dica Aviso Importante Solução Entrega pontos ponto Capítulo Índice Apêndice",
  };
  const words = Object.entries(LANGUAGES).map(([lang, text]) => {
    const values = text.split(" ").map((word, i) => `--word-${WORDS[i]}: "${word}";`).join(" ");
    return `:where(html${lang === "en" ? "" : `:lang(${lang})`}) { ${values} }`;
  }).join("\n");

  // [class, numbered, italic body]
  const ENVIRONMENTS = [
    ["theorem", true, true],
    ["lemma", true, true],
    ["corollary", true, true],
    ["proposition", true, true],
    ["conjecture", true, true],
    ["definition", true, false],
    ["example", true, false],
    ["exercise", true, false],
    ["remark", false, false],
  ];
  // [prefix of the id, class]
  const REFERENCES = [
    ["thm", "theorem"],
    ["lem", "lemma"],
    ["cor", "corollary"],
    ["prp", "proposition"],
    ["cnj", "conjecture"],
    ["def", "definition"],
    ["exm", "example"],
    ["exr", "exercise"],
  ];
  const head = (cls) => `:where(.${cls}) > :first-child > .head::before`;

  const environments = ENVIRONMENTS.map(([cls, numbered, italic]) => {
    const number = numbered ? ` " " var(--chapter) counter(theorem)` : "";
    return [
      numbered ? `:where(.${cls}) { counter-increment: theorem; }` : "",
      `${head(cls)} { content: var(--word-${cls})${number} ". "; }`,
      `:where(.${cls}) > :first-child > .head[title]::before { content: var(--word-${cls})${number} " (" attr(title) "). "; }`,
      italic ? `:where(.${cls}) p, :where(.${cls}) li { font-style: italic; }` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }).join("\n");

  const references = REFERENCES.map(
    ([prefix, cls]) => `:where(a.xref-${prefix})::after { content: var(--word-${cls}) " " var(--target-chapter) target-counter(attr(href), theorem); }`,
  ).join("\n");

  root.HELIUM_BLOCKS_CSS = `
/* ---------- Blocks: environments, figures, equations, notes, references, footnotes ----------
   (the same in every template; the selectors have no specificity, so the rules above win) */

/* the words, in the language of the document (\`lang\`) */
${words}

:where(body) { counter-reset: section subsection subsubsection theorem figure table equation exercise appendix; }
/* counter-set and not counter-reset, which would make a new counter inside the one of the body: the h3 before
   the next h2 would go on with that one, and the numbers would be 1.1, 2.2, 3.3 */
:where(main h2:not(.unnumbered)) { counter-increment: section; counter-set: subsection 0 subsubsection 0; }
:where(main h2.appendix:not(.unnumbered)) { counter-increment: appendix; }
:where(main h3:not(.unnumbered)) { counter-increment: subsection; counter-set: subsubsection 0; }
:where(main h4:not(.unnumbered)) { counter-increment: subsubsection; }
/* the number of the section that something is in, of the target of a reference, and of an entry of the table of
   contents: an appendix has a letter */
:where(body) {
  --section: counter(section);
  --target-section: target-counter(attr(href), section);
  --entry-section: target-counter(attr(data-target), section);
  --section-word: var(--word-section);
}
:where(section.appendix) { --section: counter(appendix, upper-alpha); }
:where(a.xref-appendix) { --target-section: target-counter(attr(href), appendix, upper-alpha); --section-word: var(--word-appendix); }
:where(.toc .appendix) { --entry-section: target-counter(attr(data-target), appendix, upper-alpha); }
/* with the option \`chapter-numbers\` figures, tables, equations and theorems count within their chapter: Figure 2.1 */
:where(body) { --chapter: ""; --target-chapter: ""; }
:where(body.chapter-numbers), :where(body.chapter-numbers section.appendix) { --chapter: var(--section) "."; }
:where(body.chapter-numbers), :where(body.chapter-numbers a.xref-appendix) { --target-chapter: var(--target-section) "."; }
:where(body.chapter-numbers main h2:not(.unnumbered)) {
  counter-set: subsection 0 subsubsection 0 theorem 0 figure 0 table 0 equation 0;
}

/* Page breaks: a heading stays with its text. A table or a code block of up to seven rows or lines stays whole, and of
   a longer one at least four are on each page, so that there is never a large gap (\`break-inside: avoid\` leaves one). */
:where(h1, h2, h3, h4, h5, h6) { break-after: avoid; }
:where(tr, .codeblock > div) { break-inside: avoid; }
:where(thead tr, tr:nth-child(-n+3), .codeblock > div:nth-child(-n+3)) { break-after: avoid; }
:where(tr:nth-last-child(-n+3), .codeblock > div:nth-last-child(-n+3)) { break-before: avoid; }

/* Widths and heights: an image fits the page with its caption; a word that is longer than the line is broken. In a table
   only the cells with a very long word break it (see longWords in markdown.js), or the numbers beside it would break too. */
:where(img, svg) { max-width: 100%; max-height: 80vh; object-fit: contain; }
:where(body) { overflow-wrap: break-word; }
:where(.long-word) { overflow-wrap: anywhere; }

/* Fenced divs start with an empty span.head, which carries the run-in label. */
:where(.head) { font-weight: bold; font-style: normal; }
:where(.head-only) { margin-bottom: 0.2em; }
/* a paragraph for nothing but the label, which only these have: a class of one's own starts with its content */
:where(div:not(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark, .proof, .solution, .table, .note, .tip, .warning, .important)) > .head-only { display: none; }
:where(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark, .proof, .solution) {
  margin: 0.8em 0;
}
${environments}

:where(.proof) > :first-child > .head::before { content: var(--word-proof) ". "; }
:where(.proof) > :first-child > .head[title]::before { content: var(--word-proof) " (" attr(title) "). "; }
:where(.proof) > :first-child > .head { font-weight: normal; font-style: italic; }
/* ::: solution, after its exercise */
:where(.solution) > :first-child > .head::before { content: var(--word-solution) ". "; }
:where(.solution) > :first-child > .head[title]::before { content: var(--word-solution) " (" attr(title) "). "; }
:where(.proof) > p:last-child::after { content: "\\A0\\A0\\A0\\220E"; }

/* ![The caption](image.png){#fig-name} in a paragraph of its own, or ::: {.figure #fig-name}: the content, then the
   caption as the last paragraph.
   ::: {.table #tbl-name}: the caption as the first paragraph, then the table. */
:where(.figure) { counter-increment: figure; margin: 1em 0; text-align: center; break-inside: avoid; }
:where(.figure) > p { text-align: center; }
:where(.figure) > figcaption { font-size: 0.9em; margin-top: 0.4em; }
:where(.figure) > figcaption::before { content: var(--word-figure) " " var(--chapter) counter(figure) ". "; font-weight: bold; }
:where(.table) { counter-increment: table; margin: 1em 0; }
:where(.table) > p:first-child { font-size: 0.9em; text-align: center; margin-bottom: 0.4em; break-after: avoid; }
:where(.table) > p:first-child::before { content: var(--word-table) " " var(--chapter) counter(table) ". "; font-weight: bold; }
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
:where(.equation)::after { content: "(" var(--chapter) counter(equation) ")"; justify-self: end; }

/* ::: note, ::: tip, ::: warning, ::: important */
:where(.note, .tip, .warning, .important) {
  margin: 1em 0;
  padding: 0.5em 0.8em;
  border-left: 2.5pt solid #8a96a8;
  background-color: #f3f5f8;
  break-inside: avoid;
}
:where(.note, .tip, .warning, .important) > :last-child { margin-bottom: 0; }
:where(.note) > :first-child > .head::before { content: var(--word-note) ". "; }
:where(.tip) > :first-child > .head::before { content: var(--word-tip) ". "; }
:where(.warning) > :first-child > .head::before { content: var(--word-warning) ". "; }
:where(.important) > :first-child > .head::before { content: var(--word-important) ". "; }
:where(.note, .tip, .warning, .important) > :first-child > .head[title]::before { content: attr(title) ". "; }
:where(.tip) { border-left-color: #3f8f5a; background-color: #f0f7f2; }
:where(.warning) { border-left-color: #c47f17; background-color: #fcf5ea; }
:where(.important) { border-left-color: #b83a33; background-color: #fbeeed; }

/* @kind-name: the word and the number; ?? if there is no such id */
:where(a.xref) { color: inherit; text-decoration: none; }
:where(a.xref) .xref-id { display: none; }
${references}
:where(a.xref-fig)::after { content: var(--word-figure) " " var(--target-chapter) target-counter(attr(href), figure); }
:where(a.xref-tbl)::after { content: var(--word-table) " " var(--target-chapter) target-counter(attr(href), table); }
:where(a.xref-eq)::after { content: "(" var(--target-chapter) target-counter(attr(href), equation) ")"; }
/* a section is referred to by its number if the page shows one (the option \`numbered\`; h2 to h4 without
   the class unnumbered), else by its title */
:where(a.xref-sec)::after { content: var(--section-word) " " var(--target-section); }
:where(a.xref-sec[class*="xref-level-"])::after {
  content: var(--section-word) " " open-quote target-text(attr(href)) close-quote;
}
:where(body.numbered a.xref-sec.xref-level-2:not(.xref-unnumbered))::after { content: var(--section-word) " " var(--target-section); }
:where(body.numbered a.xref-sec.xref-level-3:not(.xref-unnumbered))::after {
  content: var(--section-word) " " var(--target-section) "." target-counter(attr(href), subsection);
}
:where(body.numbered a.xref-sec.xref-level-4:not(.xref-unnumbered))::after {
  content: var(--section-word) " " var(--target-section) "." target-counter(attr(href), subsection) "."
    target-counter(attr(href), subsubsection);
}
:where(a.xref-missing)::after { content: "??"; font-weight: bold; }

/* :::: columns, with a ::: column for each */
:where(.columns) { display: flex; gap: 1.5em; }
:where(.column) { flex: 1; }

/* the table of contents, $toc$ in template.html */
:where(.toc) ul { margin: 0; padding: 0; list-style: none; }
:where(.toc-title)::before { content: var(--word-contents); }
:where(.toc-entry) { text-align: left; }
:where(.toc-entry) a { color: inherit; text-decoration: none; }
:where(.toc-entry)::before { display: inline-block; }
:where(.toc-entry)::after { content: leader(". ") " " target-counter(attr(data-target), page); }
:where(body.numbered .toc-2:not(.unnumbered)) > .toc-entry::before {
  content: var(--entry-section); min-width: 1.6em;
}
:where(body.numbered .toc-3:not(.unnumbered)) > .toc-entry::before {
  content: var(--entry-section) "." target-counter(attr(data-target), subsection); min-width: 2.4em;
}
:where(body.numbered .toc-4:not(.unnumbered)) > .toc-entry::before {
  content: var(--entry-section) "." target-counter(attr(data-target), subsection) "."
    target-counter(attr(data-target), subsubsection);
  min-width: 3.2em;
}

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
:where(header .abstract-title)::before { content: var(--word-abstract) "."; }
`;

  // An option that several templates have goes by the same id in all of them, since the page keeps the values that
  // were changed by id: they stay when another template is chosen. These are the ones about the page.
  root.HELIUM_PAGE_NUMBERS_OPTION = (numbers) => `  - id: page-numbers
    title: Page numbers
    type: class-select
    default: page-numbers-${numbers}
    options:
      - { label: None, value: page-numbers-none }
      - { label: Bottom left, value: page-numbers-left }
      - { label: Bottom center, value: page-numbers-center }
      - { label: Bottom right, value: page-numbers-right }
`;
  root.HELIUM_PAGE_OPTIONS = ({ top, bottom, left, right, numbers }) => `  - id: page-size
    title: Page size
    type: variable-select
    default: A4
    options:
      - { label: A4, value: A4 }
      - { label: US Letter, value: letter }
      - { label: A5, value: A5 }
${Object.entries({ top, bottom, left, right }).map(([side, value]) => `  - id: margin-${side}
    title: ${side[0].toUpperCase()}${side.slice(1)} margin
    type: variable-number
    default: ${value}
    min: 0
    max: 60
    format: mm
`).join("")}${numbers ? root.HELIUM_PAGE_NUMBERS_OPTION(numbers) : ""}`;
  // The colours of the text and of the links. Links are left to the template as long as no colour is chosen:
  // `a { color: var(--link-color, var(--accent)); }`.
  root.HELIUM_COLOR_OPTIONS = ({ text, link = null }) => `  - id: text-color
    title: Text color
    type: variable-color
    default: '${text}'
  - id: link-color
    title: Link color
    type: variable-color
    optional: true
${link ? `    default: '${link}'\n` : ""}`;
  // The page numbers are named pages: a page takes the name of the body's `page`.
  root.HELIUM_PAGE_NUMBERS_CSS = (style) => ["left", "center", "right"].map((side) =>
    `body.page-numbers-${side} { page: numbered-${side}; }
@page numbered-${side} { @bottom-${side} { content: counter(page); ${style} } }`).join("\n");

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
<div class="abstract-title"></div>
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
