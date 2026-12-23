const test = require("node:test");
const assert = require("node:assert/strict");
const { lines, joined } = require("../public/text-layer.js");

// A run of text as CpuViewer.text gives it: every letter is 5 wide, a font size of 10.
const run = (block, text, x, y, more = {}) => {
  let at = x;
  const words = text.match(/\S+\s*|\s+/g).map((word) => {
    const found = [word, at, 5 * word.trimEnd().length || 5 * word.length];
    at += 5 * word.length;
    return found;
  });
  return { block, node: block, role: "P", slot: block, size: 10, formula: false, x, y, words, ...more };
};
const textOf = (line) => line.words.map((word) => word.text).join("");
// what is copied if everything on the pages is selected
const copied = (...pages) => joined(pages.flatMap((found, page) => found.map((line) => ({ text: textOf(line), line: { ...line, page } }))));

test("text layer: the runs of a line are put together, and each word reaches to the next", () => {
  const [line, next] = lines([run(1, "A bold ", 0, 20), run(1, "word", 40, 20), run(1, "and more", 0, 32)]);
  assert.equal(textOf(line), "A bold word");
  assert.deepEqual(line.words.map(({ width }) => width), [10, 30, 20]);
  assert.deepEqual([line.x, line.right], [0, 60]);
  assert.equal(textOf(next), "and more");
  assert.ok(Math.abs(line.top + line.height - next.top) < 1e-9, "nothing is between the lines");
});

test("text layer: a superscript is part of its line", () => {
  const found = lines([run(1, "text", 0, 20), run(1, "1", 20, 16, { size: 6 }), run(1, "goes on", 0, 32)]);
  assert.deepEqual(found.map(textOf), ["text1", "goes on"]);
  assert.equal(found[0].y, 20);
});

test("text layer: a formula is one piece, in the text and on its own", () => {
  const formula = { formula: true, node: 7 };
  const [line] = lines([run(1, "Let ", 0, 20), run(1, "a", 20, 20, formula), run(1, "\u2061", 25, 20, formula), run(1, "2", 25, 14, formula), run(1, " be", 30, 20)]);
  assert.deepEqual(line.words.map((word) => word.text), ["Let ", "a2", " ", "be"]);
  assert.equal(line.height, 11.5, "the exponent does not make the line higher");
  // the sum has its limit below, and the number of the equation is another block
  const found = lines([run(1, "S", 50, 20, formula), run(1, "i", 50, 32, formula), run(1, "x", 60, 20, formula), run(2, "(1)", 200, 22)]);
  assert.equal(copied(found), "Six\t(1)");
});

test("text layer: paragraphs are copied without their line breaks and hyphens", () => {
  const paragraph = [run(1, "The first line of the para\u00ad", 0, 20), run(1, "graph is long, and a well-", 0, 32), run(1, "known word stays.", 0, 44)];
  const found = lines([...paragraph, run(2, "Another one.", 0, 60)]);
  assert.equal(copied(found), "The first line of the paragraph is long, and a well-known word stays.\n\nAnother one.");
});

test("text layer: a line that ends early was ended on purpose", () => {
  const verse = [run(1, "Short,", 0, 20), run(1, "a much longer line follows it", 0, 32), run(1, "and goes on", 0, 44)];
  assert.equal(copied(lines(verse)), "Short,\na much longer line follows it and goes on");
});

test("text layer: floats and notes, which are painted first, come after the text", () => {
  const caption = run(1, "Figure 1. A caption", 0, 10, { slot: 5 });
  const note = run(2, "1. A note", 0, 200, { slot: 8 });
  const text = [run(3, "A title", 0, 30, { slot: 0 }), run(4, "Some words of text", 0, 50, { slot: 4 }), run(5, "and some more of them", 0, 70, { slot: 9 })];
  const found = lines([caption, note, ...text]);
  assert.deepEqual(found.map(textOf), ["A title", "Some words of text", "and some more of them", "Figure 1. A caption", "1. A note"]);

  // a letterhead has a position of its own and is painted last
  const head = run(9, "Sender", 0, 0, { slot: -1 });
  assert.deepEqual(lines([caption, note, ...text, head]).map(textOf), ["Sender", ...found.map(textOf)]);

  // a note that is longer than the text before its number
  const long = run(1, "1. A note of a great many words, more than there are above it", 0, 200, { slot: 2 });
  assert.deepEqual(lines([long, run(2, "Text1", 0, 20, { slot: 1 }), run(3, "More.", 0, 40, { slot: 3 })]).map(textOf).slice(0, 2), ["Text1", "More."]);
});

test("text layer: a paragraph goes on on the next page, over the note between its parts", () => {
  const first = lines([run(1, "1. A note", 0, 200, { slot: 6, node: 9 }), run(2, "The paragraph is bro\u00ad", 0, 180, { slot: 5, node: 4 })]);
  const second = lines([run(1, "ken by the page.", 0, 20, { slot: 5, node: 4 }), run(2, "The next.", 0, 40, { slot: 7, node: 5 })]);
  assert.equal(copied(first, second), "The paragraph is broken by the page.\n\n1. A note\n\nThe next.");

  // a figure at the top of the page, from further up in the document
  const figure = lines([run(1, "Figure 1.", 0, 5, { slot: 3, node: 3 }), run(2, "ken by the page.", 0, 20, { slot: 5, node: 4 })]);
  assert.equal(copied(first, figure), "The paragraph is broken by the page.\n\n1. A note\n\nFigure 1.");
});

test("text layer: lists, tables and code keep their lines", () => {
  const item = (n, y) => [run(10 + n, `item ${n}`, 20, y, { slot: 2 * n + 1, role: "LBody" }), run(20 + n, `${n}.`, 5, y, { slot: 2 * n, role: "Lbl" })];
  assert.equal(copied(lines([...item(1, 20), ...item(2, 32)])), "1. item 1\n2. item 2");

  const cell = (block, text, x, y) => run(block, text, x, y, { role: "TD" });
  assert.equal(copied(lines([cell(1, "a", 0, 20), cell(2, "b", 50, 20), cell(3, "c", 0, 32), cell(4, "d", 50, 32)])), "a\tb\nc\td");

  const box = { id: 0, x: 0, y: 0, width: 300, height: 100, oneText: false };
  const code = [run(1, "def f(x):", 5, 20), run(2, "\u00a0\u00a0", 5, 32, { slot: undefined, node: undefined }), run(3, "\u00a0\u00a0\u00a0\u00a0return x", 5, 44)];
  assert.equal(copied(lines(code, [box])), "def f(x):\n  \n    return x");
  const pre = [run(1, "a longer first line", 5, 20), run(1, "second", 5, 32)];
  assert.equal(copied(lines(pre, [{ ...box, oneText: true }])), "a longer first line\nsecond");
});

test("text layer: a page without text", () => {
  assert.deepEqual(lines([]), []);
  assert.equal(joined([]), "");
});
