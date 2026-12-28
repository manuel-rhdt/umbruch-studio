// Difficult documents with every template: nothing runs off the page, no text is lost or printed twice, there are no
// blank pages, and what belongs together is not torn apart. The content is made up here, so that it can be found again:
// every word that is looked for is unique, like `q12z`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const pkg = path.join(__dirname, "../public/umbruch");
const js = path.join(pkg, "umbruch_wasm.js");
const skip = fs.existsSync(js) && /class CpuViewer/.test(fs.readFileSync(js, "utf8")) ? false : "public/umbruch has no CpuViewer (run scripts/build-viewer.sh)";

const TEMPLATES = ["default", "letter", "article", "report", "book", "slides", "sheet"];
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const LOREM = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";
const svg = (width, height) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#abc"/></svg>`);
const FILES = { "assets/tall.svg": svg(600, 3000), "assets/wide.svg": svg(4000, 300), "assets/mid.svg": svg(500, 300), "assets/small.svg": svg(40, 30) };
const table = (rows, columns, cell) => [
  `| ${times(columns, (j) => `Head ${j}`).join(" | ")} |`,
  `|${"---|".repeat(columns)}`,
  ...times(rows, (i) => `| ${times(columns, (j) => cell(i, j)).join(" | ")} |`),
].join("\n");
const front = (title) => `---\ntitle: ${title}\nauthor: A. Author\nabstract: ${LOREM}\n---\n\n`;

// each gets `mark()`, which makes the next unique word
const DOCUMENTS = {
  "a long scientific article": (mark) => front("Exceptionally long title words ".repeat(8)) + times(12, (i) => `# Section ${i} with ${"many words ".repeat(i)}{#sec-${i}}

${times(4, () => `${mark()} ${LOREM} ${LOREM} See @eq-${i}, @fig-${i} and @sec-${(i + 5) % 12}. ${mark()}[^${i}]`).join("\n\n")}

$$ E_{${i}} = \\sum_{k=0}^{n} a_k x^k $$ {#eq-${i}}

![${mark()} ${LOREM}](assets/mid.svg){#fig-${i}}

::: {.theorem #thm-${i}}
${mark()} ${LOREM}
:::

[^${i}]: ${mark()} ${LOREM}`).join("\n\n"),
  "many images": (mark) => times(24, (i) => `${mark()} ${LOREM}\n\n![${mark()}](assets/${["tall", "wide", "mid", "small"][i % 4]}.svg)`).join("\n\n"),
  "long and dense tables": (mark) => `${table(120, 4, () => mark())}\n\n${mark()}\n\n${table(12, 5, (i, j) => (j ? "1234.56" : mark()))}\n\n::: {.table #tbl-a}\nCaption ${mark()}\n\n${table(60, 3, () => mark())}\n:::`,
  "code and addresses": (mark) => times(6, (i) => `## \`${"module.".repeat(10)}f${i}\`

${mark()} https://example.org/${"averylongpathsegment/".repeat(8)}index.html and \`${"module.submodule.".repeat(9)}f\` and ${"a9f3".repeat(40)} ${mark()}

\`\`\`python
${times(i * 15 + 2, () => mark()).join("\n")}
x = ${"some_function(argument_one, argument_two) + ".repeat(6)}1
\`\`\`

${table(2, 3, (_, j) => (j ? `https://example.org/${"segment".repeat(7)}` : mark()))}`).join("\n\n"),
  "several languages": (mark) => times(8, () => `${mark()} ${"Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft ".repeat(3)} Őszi žluťoučký kůň ${mark()}\n\n${"Ελληνικά και русский текст с длинными словами ".repeat(6)} ${mark()}`).join("\n\n"),
  "nested lists, quotes and notes": (mark) => times(10, (i) => `- ${mark()} ${LOREM}\n  - ${mark()}\n    - ${mark()} ${"x".repeat(150)}\n\n> ${mark()} ${LOREM}\n\n::: note\n${mark()} ${LOREM}\n:::\n\nTerm ${i}\n: ${mark()} ${LOREM}`).join("\n\n"),
  "very little": (mark) => mark(),
  "one very long paragraph": (mark) => times(300, () => `${mark()} dolor sit amet`).join(" "),
};

let viewer;
async function layOut(template, source) {
  const { convert } = await import("../worker/src/convert.js");
  const { overflow } = await import("../worker/src/overflow.js");
  const { engineProblems, unique } = await import("../worker/src/problems.js");
  if (!viewer) {
    const module = await import(pathToFileURL(js).href);
    await module.default({ module_or_path: fs.readFileSync(path.join(pkg, "umbruch_wasm_bg.wasm")) });
    viewer = new module.CpuViewer();
  }
  const files = new Map(Object.entries({ "main.md": Buffer.from(source), ...Object.fromEntries(Object.entries(FILES).filter(([name]) => source.includes(name))) }));
  const converted = await convert("markdown", files, { template, csl: {}, load: async (url) => assert.fail(`${url} was asked for`) });
  const count = viewer.load(converted.html);
  const server = { layout: (html, { select }) => ({ elements: viewer.query(select.selector, select.attributes, select.lines) }) };
  const [width] = viewer.page_size(0);
  const problems = unique([...converted.problems, ...engineProblems(viewer.log, converted), ...overflow(server, converted.html, { kind: "markdown", pageSize: [width * 0.75] })]);
  const pages = times(count, (page) => viewer.text(page));
  // where each unique word is: word -> [{ page, y }]
  const words = new Map();
  pages.forEach((runs, page) => {
    for (const run of runs) {
      for (const [word] of run.words.map(([text]) => text).join("").matchAll(/q\d+z/g)) words.set(word, [...(words.get(word) ?? []), { page, y: run.y }]);
    }
  });
  const images = viewer.query("img", [], false).map(({ fragments }) => fragments[0]);
  return { problems, pages, words, images };
}

for (const template of TEMPLATES) {
  test(`stress: ${template}`, { skip }, async (t) => {
    for (const [name, make] of Object.entries(DOCUMENTS)) {
      await t.test(name, async () => {
        const marks = [];
        const source = make(() => marks[marks.push(`q${marks.length}z`) - 1]);
        const { problems, pages, words, images } = await layOut(template, source);
        // (not every template has an abstract, and umbruch says how it shapes a long text)
        assert.deepEqual(problems.filter(({ severity, code }) => severity === "error" || code === "content_overflow").map(({ code, message }) => `${code}: ${message}`), []);
        assert.deepEqual(marks.filter((mark) => words.get(mark)?.length !== 1).map((mark) => `${mark}: ${words.get(mark)?.length ?? 0} times`), []);
        const blank = pages.flatMap((runs, page) => (runs.length || images.some((image) => image.page === page) ? [] : [page + 1]));
        // (a book begins its parts on right-hand pages)
        if (template !== "book") assert.deepEqual(blank, []);
      });
    }

    await t.test("what belongs together", async () => {
      const n = 40;
      const parts = times(n, (i) => {
        const id = (k) => `q${i * 100 + k}z`;
        const filler = times(1 + ((i * 7) % 11), () => "Filler").join("\\\n");
        return [
          `### Heading ${id(1)}\n\n${id(2)} ${LOREM} ${LOREM}`,
          `![Caption ${id(3)}](assets/mid.svg)`,
          table(5, 2, (row, column) => (column ? "x" : id(10 + row))),
          `\`\`\`\n${times(5, (row) => id(20 + row)).join("\n")}\n\`\`\``,
          `::: table\nCaption ${id(30)}\n\n${table(12, 2, (row, column) => (column ? "x" : id(40 + row)))}\n:::`,
        ].map((part) => `${filler}\n\n${part}`).join("\n\n");
      });
      const { words, images } = await layOut(template, `# Part\n\n${parts.join("\n\n")}`);
      const torn = [];
      for (let i = 0; i < n; i++) {
        // (the last one: a table of contents has the heading too)
        const at = (k) => words.get(`q${i * 100 + k}z`).at(-1);
        const together = (what, a, b) => {
          if (a.page !== b.page || a.y > b.y) torn.push(`${what} ${i}`);
        };
        together("heading and text", at(1), at(2));
        together("image and caption", images[i], at(3));
        together("short table", at(10), at(14));
        together("short code", at(20), at(24));
        together("table and its caption", at(30), at(40));
      }
      assert.deepEqual(torn, []);
    });
  });
}
