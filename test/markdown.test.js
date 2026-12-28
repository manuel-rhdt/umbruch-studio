const test = require("node:test");
const assert = require("node:assert/strict");
const markdown = require("../public/markdown.js");

const render = (source) => markdown.render(source);

test("renders headings, emphasis and links", () => {
  const html = render("# Title\n\nSome *emphasis*, **strong** and [a link](https://example.com).");
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<em>emphasis<\/em>/);
  assert.match(html, /<strong>strong<\/strong>/);
  assert.match(html, /<a href="https:\/\/example.com">a link<\/a>/);
});

test("inline math becomes MathML", () => {
  const html = render("Euler: $e^{i\\pi} + 1 = 0$ done.");
  assert.match(html, /<p>Euler: <math display="inline"[^>]*>/);
  assert.match(html, /<msup>/);
  assert.doesNotMatch(html, /\$/);
});

test("display math, on one line and on several", () => {
  for (const source of ["$$\\frac{a}{b}$$", "$$\n\\frac{a}{b}\n$$", "$$ \\frac{a}{b}\n$$"]) {
    const html = render(source);
    assert.match(html, /<math[^>]*display="block"/, source);
    assert.match(html, /<mfrac>/, source);
    assert.doesNotMatch(html, /<p>/, source);
  }
});

test("math carries no style attribute", () => {
  assert.doesNotMatch(render("$$x$$ and $y$"), /style=/);
});

test("$$ inside a paragraph is inline display math", () => {
  const html = render("before $$x^2$$ after");
  assert.match(html, /<p>before <math[^>]*display="block"/);
});

test("dollar amounts and escaped dollars stay text", () => {
  assert.equal(render("It costs $5 and $6."), "<p>It costs $5 and $6.</p>\n");
  assert.equal(render("A \\$ sign and \\$x\\$."), "<p>A $ sign and $x$.</p>\n");
});

test("an unclosed $$ block is left alone", () => {
  assert.doesNotMatch(render("$$\nx^2\n\nno closing"), /<math/);
});

test("math is not parsed inside code", () => {
  const html = render("`$x$`\n\n```\n$$y$$\n```\n");
  assert.doesNotMatch(html, /<math/);
  assert.match(html, /<code>\$x\$<\/code>/);
});

test("invalid TeX renders an error instead of throwing", () => {
  const html = render("$\\notacommand{x}$");
  assert.match(html, /<math/);
});

test("code blocks keep indentation without <pre>", () => {
  const html = render("```\nif x:\n    y  =  <1>\n\nz\n```\n");
  assert.doesNotMatch(html, /<pre/);
  assert.match(html, /<div class="codeblock">/);
  assert.match(html, /<div>if x:<\/div>/);
  assert.match(html, /<div>&#160;&#160;&#160;&#160;y&#160;&#160;=&#160;&#160;&lt;1&gt;<\/div>/);
  assert.match(html, /<div>&#160;<\/div>/);
});

test("language fences color code while preserving whitespace and escaping HTML", () => {
  const html = render('```js\n  const tag = "<img>"; // example\n\n  run(tag);\n```\n');
  assert.match(html, /class="codeblock language-js"/);
  assert.match(html, /&#160;&#160;<span class="syntax-keyword">const<\/span>/);
  assert.match(html, /<span class="syntax-string">&quot;&lt;img&gt;&quot;<\/span>/);
  assert.match(html, /<span class="syntax-comment">\/\/ example<\/span>/);
  assert.match(html, /<div>&#160;<\/div>/);
  assert.doesNotMatch(html, /<img>/);
});

test("language classes in fence attributes work and unknown languages stay readable", () => {
  const python = render("```{.python}\ndef cost():\n    return 2\n```\n");
  assert.match(python, /class="codeblock language-python"/);
  assert.match(python, /<span class="syntax-keyword">def<\/span>/);
  const plain = render("```unknown\n<hello>\n```\n");
  assert.match(plain, /class="codeblock language-unknown"><div>&lt;hello&gt;<\/div>/);
  assert.doesNotMatch(plain, /syntax-/);
});

test("raw HTML passes through", () => {
  assert.match(render('<div class="x">hi</div>'), /<div class="x">hi<\/div>/);
});

test("headings lists level, text and line, ignoring code blocks", () => {
  const found = markdown.headings("# One\n\ntext\n\n```\n# not a heading\n```\n\n## Two with `code` and $x$\n");
  assert.deepEqual(found, [
    { level: 1, text: "One", line: 0 },
    { level: 2, text: "Two with code and x", line: 8 },
  ]);
});

test("the front matter is data, and the text goes into <main>", () => {
  const doc = markdown.renderDocument("---\ntitle: T\ndate: 2026-11-28\n---\n\n## One\n\ntext\n");
  assert.deepEqual(doc.errors, []);
  assert.deepEqual(doc.meta, { title: "T", date: "2026-11-28" });
  assert.equal(doc.html, "<main>\n<h2 id=\"one\">One</h2>\n<p>text</p>\n</main>\n");
});

test("empty lines may come before the front matter", () => {
  const { meta, body } = markdown.splitFrontMatter("\n  \n---\ntitle: T\n---\nText\n");
  assert.equal(meta.title, "T");
  assert.equal(body, "\n\n\n\n\nText\n");
  assert.deepEqual(markdown.splitFrontMatter("\n---\n\nText\n\n---\n").meta, {});
});

test("a colon in a value is explained", () => {
  const errors = (yaml) => markdown.splitFrontMatter(`\n---\nlang: de\n${yaml}\n---\n`).errors;
  assert.deepEqual(errors("title: Gauss: a note"), ['front matter: bad indentation of a mapping entry (line 4): a value with a colon needs quotes, title: "Gauss: a note"']);
  assert.doesNotMatch(errors("title: [a")[0], /quotes/);
  assert.deepEqual(errors('title: "Gauss: a note"'), []);
});

test("bad front matter is reported and keeps line numbers", () => {
  assert.equal(markdown.renderDocument("Text\n\n# Later\n").html, "<main>\n<p>Text</p>\n<h1 id=\"later\">Later</h1>\n</main>\n");
  assert.equal(markdown.renderDocument("").html, "<main>\n</main>\n");
  const bad = markdown.renderDocument("---\ntitle: [unclosed\n---\n# H\n");
  assert.equal(bad.errors.length, 1);
  assert.deepEqual(markdown.headings("---\ntitle: T\n---\n# H\n"), [{ level: 1, text: "H", line: 3 }]);
});

test("attributes on headings, links and code", () => {
  assert.equal(render("## Intro {#sec-intro .unnumbered}"), '<h2 id="sec-intro" class="unnumbered">Intro</h2>\n');
  assert.match(render("[x](u){target=_blank}"), /<a href="u" target="_blank">x<\/a>/);
});

test("bracketed spans", () => {
  assert.equal(render("[Small caps]{.smallcaps}"), '<p><span class="smallcaps">Small caps</span></p>\n');
});

test("fenced divs carry id, classes and attributes, with a head span for the label", () => {
  const html = render("::: {.theorem #thm-a title=\"Gauss\"}\nText.\n:::\n");
  assert.equal(html, '<div class="theorem" id="thm-a" title="Gauss">\n<p><span class="head" title="Gauss"></span>Text.</p>\n</div>\n');
  assert.equal(render("::: note\n- item\n:::\n"), '<div class="note">\n<p class="head-only"><span class="head"></span></p>\n<ul>\n<li>item</li>\n</ul>\n</div>\n');
});

test("cross-references know the kind of their target, and mark missing ones", () => {
  const html = render("## A {#sec-a}\n\n### B {#sec-b}\n\nSee @sec-a, @sec-b, @thm-x and mail ada@sec-x.org.\n");
  assert.match(html, /<a class="xref xref-sec xref-level-2" href="#sec-a"><span class="xref-id">sec-a<\/span><\/a>/);
  assert.match(html, /<a class="xref xref-sec xref-level-3" href="#sec-b">/);
  assert.match(html, /<a class="xref xref-thm xref-missing" href="#thm-x">/);
  assert.match(html, /ada@sec-x\.org/);
});

test("the abstract can refer to the text", () => {
  const { abstract } = markdown.templateVariables(markdown.renderBody("---\nabstract: See @tbl-a.\n---\n::: {.table #tbl-a}\nCaption.\n:::\n"));
  assert.match(abstract, /^See <a class="xref xref-tbl" href="#tbl-a">/);
});

test("labelled equations, with braces in the math", () => {
  assert.match(render("$$ \\{x\\} $$ {#eq-set}"), /^<div class="equation" id="eq-set"><math display="block"/);
  assert.match(render("See @eq-set.\n\n$$x$$ {#eq-set}\n"), /class="xref xref-eq" href="#eq-set"/);
  assert.doesNotMatch(render("$$x^{2}$$"), /equation/);
});

test("footnotes float from the first reference and repeated calls link to the same body", () => {
  const html = render("Text[^1] continues.[^1]\n\n[^1]: A *note*.\n");
  assert.match(html, /<p>Text<span class="footnote" id="fn1" role="doc-footnote" data-footnote-number="1">A <em>note<\/em>\.<\/span> continues\./);
  assert.match(html, /<sup class="footnote-ref"><a href="#fn1" id="fnref1:1">1<\/a><\/sup>/);
  assert.doesNotMatch(html, /<section|footnote-backref/);
  assert.equal((html.match(/role="doc-footnote"/g) ?? []).length, 1);
});

test("multiblock footnotes keep their content within a valid inline wrapper", () => {
  const html = render("Text[^note] after.\n\n[^note]: First paragraph.\n\n    Second paragraph.\n\n    - List item\n");
  assert.match(html, /<span class="footnote-block footnote-p">First paragraph\.<\/span>/);
  assert.match(html, /<span class="footnote-block footnote-p">Second paragraph\.<\/span>/);
  assert.match(html, /<span class="footnote-block footnote-li">List item<\/span>/);
  assert.match(html, /<\/span> after\.<\/p>/);
  assert.equal((html.match(/<p>/g) ?? []).length, 1);
});

test("definition lists", () => {
  assert.equal(render("Term\n: Definition\n"), "<dl>\n<dt>Term</dt>\n<dd>Definition</dd>\n</dl>\n");
});

test("blocks carry their source lines only when asked, also the ones drawn by custom rules", () => {
  const source = "# Title\n\nA paragraph\nover two lines.\n\n- one\n- two\n\n```js\ncode\n```\n\n$$\nx\n$$\n";
  const plain = markdown.renderDocument(source).html;
  assert.doesNotMatch(plain, /data-src/);
  const { html } = markdown.renderDocument(source, { sourceLines: true });
  assert.match(html, /<h1 id="title" data-src-line="0" data-src-end="1">Title<\/h1>/);
  assert.match(html, /<p data-src-line="2" data-src-end="4">A paragraph/);
  assert.match(html, /<ul data-src-line="5" data-src-end="8">/);
  assert.match(html, /<li data-src-line="6" data-src-end="8">two/);
  assert.match(html, /<[a-z]+ data-src-line="8" data-src-end="11"[^>]*>/); // the code block
  assert.match(html, /<[a-z]+ data-src-line="12" data-src-end="15"[^>]*>/); // the math block
  assert.equal((html.match(/data-src-line/g) ?? []).length, (html.match(/data-src-end/g) ?? []).length);
});

test("\\label inside display math names the equation and is removed from the TeX", () => {
  const html = render("$$\n\\int_0^1 x\\,dx = \\tfrac12 \\label{eq:half}\n$$\n\nSee @eq:half.");
  assert.match(html, /<div class="equation" id="eq:half"><math/);
  assert.doesNotMatch(html, /label/);
  assert.match(html, /<a class="xref xref-eq" href="#eq:half"><span class="xref-id">eq:half<\/span><\/a>/);
});

test("\\label works on one line, in an aligned environment, and with the hyphen form", () => {
  assert.match(render("$$ x^2 \\label{eq-sq} $$"), /id="eq-sq"/);
  const aligned = render("$$\n\\begin{aligned}\na &= b \\label{eq:a} \\\\\nc &= d\n\\end{aligned}\n$$");
  assert.match(aligned, /id="eq:a"/);
  assert.doesNotMatch(aligned, /label/);
  assert.match(render("see @eq-sq"), /xref-eq/);
});

test("an explicit {#id} wins over \\label, and every label leaves the TeX", () => {
  const html = render("$$ a \\label{eq:one} \\\\ b \\label{eq:two} $$ {#eq-explicit}");
  assert.match(html, /id="eq-explicit"/);
  assert.doesNotMatch(html, /label|eq:one|eq:two/);
  assert.match(render("$$ a \\label{eq:one} \\\\ b \\label{eq:two} $$"), /id="eq:one"/); // the first label names it
});

test("a line break before the word label is not a \\label command", () => {
  const html = render("$$ a \\\\label{x} $$");
  assert.doesNotMatch(html, /class="equation"/);
});

test("\\label is left alone outside display math", () => {
  assert.match(render("Inline $x \\label{eq:no}$ and `\\label{eq:code}`"), /eq:code/);
  assert.doesNotMatch(render("Inline $x$ and `\\label{eq:code}`"), /class="equation"/);
});

test("cross-reference kinds are read from the id, with either separator", () => {
  const ids = markdown.renderBody("$$ x \\label{thm:a} $$\n\n## S {#sec-s}\n\n@sec-s and @thm:a\n").model.ids;
  assert.equal(ids["thm:a"], "div");
  assert.match(render("@lem:name and @eq-x."), /xref-lem[^>]*href="#lem:name"/);
  assert.doesNotMatch(render("write to ada@sec-x.org and ada@sec:x.org"), /xref/);
});

test("an empty link to an id of a known kind is a cross-reference", () => {
  const html = render("## S {#sec-s}\n\nSee [](#sec-s), [](#eq:gauss) and [](#thm-nope).");
  assert.match(html, /See <a class="xref xref-sec xref-level-2" href="#sec-s"><span class="xref-id">sec-s<\/span><\/a>,/);
  assert.match(html, /<a class="xref xref-eq xref-missing" href="#eq:gauss">/);
  assert.match(html, /<a class="xref xref-thm xref-missing" href="#thm-nope">/);
});

test("a link with text, or to an id without a known kind, stays an ordinary link", () => {
  const html = render("## S {#sec-s}\n\n[the section](#sec-s) and [](#intro) and [](https://example.com/#sec-s).");
  assert.match(html, /<a href="#sec-s">the section<\/a>/);
  assert.match(html, /<a href="#intro"><\/a>/);
  assert.match(html, /<a href="https:\/\/example.com\/#sec-s"><\/a>/);
  assert.doesNotMatch(html, /xref/);
});

test("link-form cross-references work in the title block, in footnotes and in lists", () => {
  const { abstract, body } = markdown.templateVariables(markdown.renderBody("---\ntitle: T\nabstract: |\n  See [](#sec-a).\n---\n\n# A {#sec-a}\n\n- item [](#sec-a)[^n]\n\n[^n]: note [](#sec-a)\n"));
  const html = abstract + body;
  assert.equal((html.match(/class="xref xref-sec xref-level-2"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /xref-missing/);
});

test("# is a section when the title is in the front matter or there are several, and else the title", () => {
  const tags = (source) => markdown.renderBody(source).body_html.match(/<h\d/g).join("");
  assert.equal(tags("---\ntitle: T\n---\n# A\n\n## B\n\n###### C\n"), "<h2<h3<h6");
  assert.equal(tags("# A\n\n## a\n\n# B\n"), "<h2<h3<h2");
  assert.equal(tags("# Title\n\n## A\n\n### a\n"), "<h1<h2<h3");
  assert.equal(tags("---\ntitle: T\n---\n## A\n\n### a\n"), "<h2<h3");
});

test("both cross-reference forms produce the same element", () => {
  assert.equal(render("# A {#sec-a}\n\n[](#sec-a)"), render("# A {#sec-a}\n\n@sec-a"));
});

test("plainText: the text of inline Markdown without its markup, math as TeX", () => {
  assert.equal(markdown.plainText("On $\\int e^{-x^2}\\,dx$ and *emphasis* and `code`"), "On \\int e^{-x^2}\\,dx and emphasis and code");
  assert.equal(markdown.plainText("A [link](https://example.com) and ![alt text](x.png)\nnext line"), "A link and alt text next line");
  assert.equal(markdown.plainText(""), "");
  assert.equal(markdown.plainText(undefined), "");
});

test("front matter is YAML 1.2 core: a date stays the text that was written", () => {
  const { meta } = markdown.splitFrontMatter("---\ndate: 2026-12-05 10:30:00\nwhen: 2026-12-05\nanswer: no\nflag: true\nn: 3\n---\n");
  assert.equal(meta.date, "2026-12-05 10:30:00");
  assert.equal(meta.when, "2026-12-05");
  assert.equal(meta.answer, "no");
  assert.equal(meta.flag, true);
  assert.equal(meta.n, 3);
});

test("a macro holds for the formulas after its definition and in the title block", () => {
  const parts = markdown.renderBody(String.raw`---
title: On $\RR$
abstract: In $\RR$.
---

$$
% the sets
\newcommand{\RR}{\mathbb{R}} \newcommand{\R}{\mathcal{R}}
\DeclareMathOperator{\tr}{tr}
\def\pair#1#2{(#1, #2)}
\newcommand\norm[1]{\lVert {#1} \rVert}
$$

$x \in \RR$, $\R$, $\tr A$, $\pair{a}{b}$, $\norm{v}$[^n]

$$ \renewcommand{\RR}{\mathbf{Q}} \RR $$ {#eq-q}

[^n]: Also in a note, $\RR$.
`);
  const { title, abstract, body } = markdown.templateVariables(parts);
  const html = title + abstract + body;
  assert.deepEqual(parts.errors, []);
  assert.equal(html.match(/ℝ/g).length, 4);
  assert.match(html, /ℛ/);
  assert.match(html, /id="eq-q"><math[^>]*>(?:(?!<\/math>).)*𝐐/);
  assert.doesNotMatch(html, /<math[^>]*><\/math>|b22222/);
});

test("macros stay in their document, and one that is defined twice does not fail", () => {
  const twice = String.raw`$\newcommand{\foo}{a} \foo$ and $\newcommand{\foo}{b} \foo$`;
  assert.deepEqual(markdown.renderDocument(twice).errors, []);
  assert.deepEqual(markdown.renderDocument(String.raw`$\foo$`).errors, [String.raw`math: Unsupported function name: \foo (line 1)`]);
});

test("errors in formulas are reported with their line", () => {
  const { errors } = markdown.renderDocument(String.raw`---
title: A $\nope$
---

Good $x$ and
bad $\SI{3}{m}$.

$$
\frac{1
$$

| a |
|---|
| $\bad$ |

Text.[^n]

[^n]: Note $x^2^3$.
`);
  assert.deepEqual(errors, [
    String.raw`math: Unsupported function name: \SI (line 6)`,
    "math: Unexpected end of input in a macro argument, expected '}' (line 8)",
    String.raw`math: Unsupported function name: \bad (line 14)`,
    "math: Double superscript (line 18)",
    String.raw`math: Unsupported function name: \nope (front matter)`,
  ]);
});

test("headings without an id get one from their text, which no other element has", () => {
  const { body_html, model } = markdown.renderBody("## Main *result*!\n\n## Main result\n\n## 2. Über `x` {.unnumbered}\n\n## $x$\n\n## Own {#main-result-2}\n\n::: {#section}\nA\n:::\n");
  assert.deepEqual([...body_html.matchAll(/<h2 [^>]*id="([^"]*)"/g)].map((m) => m[1]), ["main-result", "main-result-1", "über-x", "section-1", "main-result-2"]);
  assert.equal(model.ids["über-x"], "h2.unnumbered");
});

test("the table of contents has the sections in nested lists, without notes and links in links", () => {
  const source = "---\ntitle: T\n---\n\n# A[^n]\n\n### deep\n\n## b $x$\n\n# Proof of @sec-c {.unnumbered}\n\n# C {#sec-c}\n\n[^n]: note\n";
  const { toc } = markdown.templateVariables(markdown.renderBody(source));
  assert.equal((toc.match(/<ul>/g) ?? []).length, (toc.match(/<\/ul>/g) ?? []).length);
  assert.equal((toc.match(/<li\b/g) ?? []).length, (toc.match(/<\/li>/g) ?? []).length);
  assert.deepEqual([...toc.matchAll(/<li class="([^"]*)"><div class="toc-entry" data-target="([^"]*)">/g)].map((m) => m.slice(1)),
    [["toc-2", "#a"], ["toc-4", "#deep"], ["toc-3", "#b"], ["toc-2 unnumbered", "#proof-of"], ["toc-2", "#sec-c"]]);
  assert.doesNotMatch(toc, /footnote|note/);
  assert.match(toc, /<a href="#b">b <math/);
  assert.match(toc, /<span>Proof of <a class="xref/);
  assert.equal(markdown.templateVariables(markdown.renderBody("---\ntoc: true\n---\n\nText\n")).toc, undefined);
});

test("an appendix is an element from its heading to the next one of the top level", () => {
  const source = "---\ntitle: T\n---\n\n# A\n\n# B {.appendix #sec-b}\n\n## b\n\n$$ x $$ {#eq-x}\n\n# C {.appendix .unnumbered #sec-c}\n\n# D {#sec-d}\n\n@sec-b @eq-x @sec-c @sec-d\n\n## no {.appendix}\n";
  const { body_html, model } = markdown.renderBody(source);
  assert.equal(body_html.match(/<section class="appendix" role="doc-appendix">/g).length, 2);
  assert.match(body_html, /<h2 id="a">A<\/h2>\n<section class="appendix" role="doc-appendix">\n<h2 class="appendix" id="sec-b">/);
  assert.match(body_html, /<\/section>\n<h2 id="sec-d">/);
  assert.deepEqual([model.ids["sec-b"], model.ids.b, model.ids["eq-x"], model.ids["sec-c"], model.ids["sec-d"]],
    ["h2.appendix", "h3.appendix", "div.appendix", "h2.unnumbered.appendix", "h2"]);
  assert.deepEqual([...body_html.matchAll(/<a class="([^"]*)"/g)].map((m) => m[1]),
    ["xref xref-sec xref-level-2 xref-appendix", "xref xref-eq xref-appendix", "xref xref-sec xref-level-2 xref-unnumbered xref-appendix", "xref xref-sec xref-level-2"]);
  assert.deepEqual(model.headings.map(({ appendix }) => appendix), [false, true, true, true, false, false]);
  const noted = markdown.renderBody("---\ntitle: T\n---\n\n# A {.appendix}\n\nText[^1]\n\n[^1]: Note\n").body_html;
  assert.match(noted, /Note<\/span><\/p>\n<\/section>\n/, "the element ends before the notes, which are taken out of the end of the text");
});

test("figures: an image with a caption in a paragraph of its own, and ::: figure", () => {
  const body = (source) => markdown.render(source).replace(/<span class="head"><\/span>/g, "").replace(/\n/g, "");
  const figure = (img, caption, attrs = "") => `<figure class="figure"${attrs}>${img}<figcaption>${caption}</figcaption></figure>`;
  assert.equal(body('![A *b* -- c](a.png "t"){#fig-a .big width=60%}'), figure('<img src="a.png" alt="A b -- c" title="t" class="big" width="60%">', "A <em>b</em> – c", ' id="fig-a"'));
  assert.equal(body('![A](a.png){alt="Other"}'), figure('<img src="a.png" alt="Other">', "A"));
  assert.match(body("See @fig-a.\n\n![A](a.png){#fig-a}"), /<a class="xref xref-fig" href="#fig-a">/);
  assert.equal(body("> ![A](a.png)"), `<blockquote>${figure('<img src="a.png" alt="A">', "A")}</blockquote>`);
  assert.match(markdown.render("![$x^2$ of @thm-a](a.png)\n\n::: {.theorem #thm-a}\nx\n:::"), /alt="x\^2 of [^"]*"><figcaption><math[^]*xref-thm[^]*<\/figcaption>/);

  // no figure: without a caption, with text beside it, with Pandoc's backslash, in a tight list or a note
  for (const source of ["![](a.png)", "![A](a.png) x", "![A](a.png)\\", "- ![A](a.png)", "x[^1]\n\n[^1]: ![A](a.png)", "| ![A](a.png) |\n|---|"]) {
    assert.doesNotMatch(body(source), /figure|figcaption|\\/, source);
    assert.match(body(source), /<img/);
  }

  // the last paragraph is the caption, else the text of the only image
  const img = '<p><img src="a.png" alt="A"></p>';
  assert.equal(body("::: {.figure #fig-a}\n![A](a.png)\n\nB\n:::"), `<figure class="figure" id="fig-a">${img}<figcaption>B</figcaption></figure>`);
  assert.equal(body("::: figure\n![A](a.png)\n:::"), `<figure class="figure">${img}<figcaption>A</figcaption></figure>`);
  assert.equal(body("::: figure\n![A](a.png)\n\n![A](a.png)\n:::"), `<figure class="figure">${img}${img}</figure>`);
  assert.equal(body("::: figure\n![A](a.png)\n\n- x\n:::"), `<figure class="figure">${img}<ul><li>x</li></ul></figure>`);
  assert.match(body("::: note\n![A](a.png)\n:::"), /<div class="note">.*<figure class="figure">.*<\/figure><\/div>/);
});
