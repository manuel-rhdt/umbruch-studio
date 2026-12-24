---
title: How This Page Was Typeset
author:
  - name: Your Name
    affiliation: Your Institute
abstract: |
  This page was laid out in your browser. Its source is Markdown with TeX math, which becomes HTML and CSS. *Umbruch*, a layout engine written in Rust and compiled to WebAssembly, then breaks it into lines, columns and pages. Edit the text and the page follows.
bibliography: assets/example.bib
---

## Introduction {#sec-intro}

LaTeX sets beautiful pages, but it is hard to turn its source into a good web page. HTML works everywhere, but browsers were not made for print: they normally fill a paragraph line by line, and have neither footnotes nor figures that float to the top of a page.

Umbruch takes HTML and CSS as the format of the document and sets it with the methods of TeX. A document class is then a style sheet: pick the Report template in the **Style** panel, and this article becomes a report without a change to its text.

## From text to page {#sec-pipeline}

::: {.figure #fig-pipeline style="float: top"}
![The steps from Markdown to PDF](assets/example-pipeline.svg)

From the source to the PDF, all in the browser.
:::

As @fig-pipeline shows, the Markdown is turned into HTML, with equations as MathML and citations in a CSL style. **Generated HTML** above the editor shows the result. Umbruch lays it out, and both the preview and the PDF are made from that layout. Your text is not sent to a server.[^requests]

## Breaking lines {#sec-lines}

Umbruch chooses all line breaks of a paragraph together, as TeX does [@knuth1981]. Let $r$ be the ratio by which the spaces of a line have to stretch or shrink to fill it. The *badness* of the line is

$$
b = \min\bigl(100\,|r|^3,\; 10^4\bigr),
$$ {#eq-badness}

and among all possible breaks those with the smallest sum of *demerits* are taken,

$$
D = \sum_{\text{lines}} (10 + b + p)^2 .
$$ {#eq-demerits}

Here $p = 50$ if the line ends with a hyphen and $p = 0$ otherwise; the hyphens come from the patterns of Liang [-@liang1983]. Two hyphens in a row and a tight line next to a loose one cost extra. Because @eq-badness grows so fast, one very loose line costs more than several slightly loose ones, and the lines before it are set differently to avoid it.

::: {.theorem #thm-cost}
If a paragraph has $n$ possible breaks and a line can start at no more than $m$ of them, the best breaks are found in $O(nm)$ steps.
:::

::: proof
The best way to reach a break depends only on the best ways to reach the breaks at which its line can start. Going through the breaks in order visits each such pair once.
:::

Page breaks are also chosen for the whole document at once, so that single lines are not left alone at the top or bottom of a page.

## Writing {#sec-writing}

@tbl-syntax lists what the syntax adds to ordinary Markdown. The **Files** panel holds the figure and the bibliography of this article, and **About** says what does not work yet.

::: {.table #tbl-syntax}
What to write and what it gives.

| Source | Result |
|----|----|
| `$e^{-x^2}$` | $e^{-x^2}$ |
| `$$ … $$ {#eq-a}` | a numbered equation |
| `@eq-badness` | @eq-badness |
| `@sec-lines` | @sec-lines |
| `[@knuth1981]` | [@knuth1981] |
| `::: theorem` | a theorem, as above |
:::

[^requests]: The page itself loads fonts and program libraries from public servers.
