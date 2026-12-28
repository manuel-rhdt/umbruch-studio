// From a word on a page to the word in the source it was made from, and back, like SyncTeX.
//
// The layout tells where every block of the Markdown is (`blocks` of the viewer, with the lines of the source) and
// what the words of a page are (`text`), but not which word of the source is which on the page. That is found by
// comparing the words around it: "the" after "solves" and before "equation" is there once. What is in no block, like
// the title from the front matter or a note, is looked for in the whole source. Everything here is plain functions.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumSourceSync = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MATH = "$"; // the key of a formula, whose text on the page is not that of its source
  const key = (word) => word.normalize("NFKD").replace(/[\p{M}\u00ad]/gu, "").toLowerCase();
  const LETTERS = /[\p{L}\p{N}][\p{L}\p{N}\p{M}\u00ad]*/gu;
  const SOURCE = /\\[\\$`]|(\$\$[^]*?\$\$|\$(?![\s$])(?:\\.|[^$\\\n])+?\$)|[\p{L}\p{N}][\p{L}\p{N}\p{M}\u00ad]*/gu;

  // The words and formulas of the source: [{ key, from, to }], places in the text
  function sourceWords(source) {
    const words = [];
    for (const m of source.matchAll(SOURCE)) {
      if (m[0][0] === "\\") continue;
      words.push({ key: m[1] ? MATH : key(m[0]), from: m.index, to: m.index + m[0].length });
    }
    return words;
  }

  // The words and formulas of the lines of a page (see text-layer.js), with their boxes:
  // [{ key, page, x, y, width, height, block }]. A word that was hyphenated is one word with the box of its start,
  // and `rest`, the box of its end.
  function pageWords(lines, page) {
    const words = [];
    let open = null; // a word that goes on in the next line
    for (const line of lines) {
      let x = line.x;
      for (const { text, width, formula } of line.words) {
        const box = { page, x, y: line.top, width, height: line.height };
        x += width;
        if (formula) {
          words.push({ key: MATH, ...box, block: line.block });
          continue;
        }
        const hyphenated = /\u00ad\s*$/.test(text);
        for (const m of text.matchAll(LETTERS)) {
          const letter = width / text.length;
          const place = { ...box, x: box.x + m.index * letter, width: m[0].length * letter };
          if (open && open.block === line.block) {
            open.key += key(m[0]);
            open.rest = place;
            open = null;
            continue;
          }
          words.push({ key: key(m[0]), ...place, block: line.block });
        }
        open = hyphenated ? words.at(-1) : null;
      }
    }
    return words;
  }

  // ---------- blocks ----------

  // elements as the viewer gives them -> [{ line, end, fragments }]
  const sourceBlocks = (found) => found.filter(({ fragments }) => fragments.length).map(({ attributes, fragments }) =>
    ({ line: Number(attributes["data-src-line"]), end: Number(attributes["data-src-end"]), fragments }));

  const contains = (box, page, x, y) =>
    box.page === page && x >= box.x - 1 && x <= box.x + box.width + 1 && y >= box.y - 1 && y <= box.y + box.height + 1;
  const size = (block) => block.end - block.line;
  const smallest = (blocks) => blocks.reduce((best, block) => (!best || size(block) <= size(best) ? block : best), null);

  const blockAt = (blocks, page, x, y) => smallest(blocks.filter(({ fragments }) => fragments.some((box) => contains(box, page, x, y))));
  const blockOfLine = (blocks, line) => smallest(blocks.filter((block) => block.line <= line && line < block.end));
  const middle = ({ page, x, y, width, height }) => [page, x + width / 2, y + height / 2];
  const wordsIn = (words, block) => words.filter((word) => block.fragments.some((box) => contains(box, ...middle(word))));

  // The index of the word nearest to a place on its page, or -1 if there is none within `reach`
  function nearest(words, page, x, y, reach = Infinity) {
    let best = -1;
    let least = reach;
    words.forEach((word, i) => {
      for (const box of word.rest ? [word, word.rest] : [word]) {
        if (box.page !== page) continue;
        const dx = Math.max(box.x - x, 0, x - box.x - box.width);
        const dy = Math.max(box.y - y, 0, y - box.y - box.height);
        const distance = Math.hypot(dx, dy);
        if (distance < least) [best, least] = [i, distance];
      }
    });
    return best;
  }

  // ---------- comparing words ----------

  const NEAR = 8; // so many words before and after a word are compared
  const WIDER = 14; // with so many of the other text, which has some more (attributes, addresses, keys)
  const STEPS = 12; // how far to go to another word if one is not in the other text

  // the length of the longest common subsequence
  function common(a, b) {
    let row = new Array(b.length + 1).fill(0);
    for (const word of a) {
      const next = [0];
      for (let i = 0; i < b.length; i++) next.push(word === b[i] ? row[i] + 1 : Math.max(row[i + 1], next[i]));
      row = next;
    }
    return row[b.length];
  }

  // Finds the word `at` of `words` in `others`: { index, step, score }, or null. If it is not there (a number that
  // the style sheet writes, a citation), the nearest word that is there is taken. `need(i)` is how many words around
  // it have to be the same; `bonus(i)` prefers some of the others when
  // several are as good; without it, one at about the same part of the text is taken.
  function match(words, at, others, { need = () => 0, bonus = null, steps = STEPS } = {}) {
    const keys = others.map((word) => word.key);
    const around = (list, i) => [list.slice(Math.max(0, i - NEAR), i).reverse(), list.slice(i + 1, i + 1 + NEAR)];
    const own = words.map((word) => word.key);
    for (let step = 0; step <= 2 * steps; step++) {
      const i = at + (step % 2 ? -(step + 1) / 2 : step / 2); // 0, -1, 1, -2, 2, ...
      if (!own[i]) continue;
      const [before, after] = around(own, i);
      let best = -1;
      let most = -Infinity;
      keys.forEach((other, k) => {
        if (other !== own[i]) return;
        const score = common(before, keys.slice(Math.max(0, k - WIDER), k).reverse()) + common(after, keys.slice(k + 1, k + 1 + WIDER));
        if (score < need(i)) return;
        const next = (keys[k - 1] === own[i - 1]) + (keys[k + 1] === own[i + 1]); // the words next to it count more
        const total = score + next / 2 + (bonus ? bonus(k) : -0.4 * Math.abs(k / keys.length - i / own.length));
        if (total > most) [best, most] = [k, total];
      });
      if (best >= 0) return { index: best, step, score: most };
    }
    return null;
  }

  // For text that is in no block, and can be anywhere: more than half of the words around it have to be the same, and
  // the word itself or one next to it has to be there. So a work in the bibliography is not taken for a sentence
  // with some of its words.
  const anywhere = (words, bonus = () => 0) => {
    const enough = Math.min(5, Math.ceil(0.6 * (words.length - 1)));
    return { need: () => enough, bonus, steps: 2 };
  };

  // ---------- both directions ----------

  const lineStarts = (source) => {
    const starts = [0];
    for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
    return starts;
  };

  // The place in the source, { from, to }, of what is at a place on a page, or null. `wordsOf(page)` gives the words
  // of a page (a promise).
  async function toSource({ source, blocks, wordsOf, page, x, y }) {
    const starts = lineStarts(source);
    const offset = (line) => starts[line] ?? source.length;
    const onPage = await wordsOf(page);
    const hit = onPage[nearest(onPage, page, x, y, 30)];
    const block = hit ? blockAt(blocks, ...middle(hit)) : blockAt(blocks, page, x, y);
    const all = sourceWords(source);
    if (block) {
      const from = offset(block.line);
      const start = { from, to: from };
      if (!hit) return start;
      const words = [];
      for (const other of new Set(block.fragments.map((box) => box.page))) words.push(...wordsIn(await wordsOf(other), block));
      const candidates = all.filter((word) => word.from >= from && word.from < offset(block.end));
      const found = candidates[match(words, nearest(words, page, x, y), candidates)?.index];
      return found ? { from: found.from, to: found.to } : start;
    }
    if (!hit) return null;
    // the title block, a note: anywhere, but rather where no block is
    const words = onPage.filter((word) => word.block === hit.block);
    const free = all.map((word) => {
      const line = starts.findLastIndex((start) => start <= word.from);
      return blockOfLine(blocks, line) ? 0 : 0.6;
    });
    const found = all[match(words, words.indexOf(hit), all, anywhere(words, (i) => free[i]))?.index];
    return found ? { from: found.from, to: found.to } : null;
  }

  // The place on the pages, { page, x, y, width, height }, of what is at a place in the source, or null.
  async function toPage({ source, blocks, wordsOf, pages, at }) {
    const starts = lineStarts(source);
    const line = starts.findLastIndex((start) => start <= at);
    const lineOf = (word) => starts.findLastIndex((start) => start <= word.from);
    const all = sourceWords(source);
    // the word at the place, or else the one before it in the line, or after it
    const pick = (words) => {
      const before = words.findLastIndex((word) => word.from <= at);
      return Math.max(0, before);
    };
    const block = blockOfLine(blocks, line);
    if (block) {
      const [first] = block.fragments;
      const words = all.filter((word) => word.from >= starts[block.line] && word.from < (starts[block.end] ?? source.length));
      const targets = [];
      for (const other of new Set(block.fragments.map((box) => box.page))) targets.push(...wordsIn(await wordsOf(other), block));
      const found = targets[match(words, pick(words), targets)?.index];
      return found ?? { ...first, height: Math.min(first.height, 24) };
    }
    // a line of the front matter or of a note
    const text = source.slice(starts[line], starts[line + 1] ?? source.length);
    const label = text.match(/^\s*(?:- +)?[\w-]+:(?=\s|$)|^\[\^[^\]]*\]:/)?.[0].length ?? 0;
    const words = all.filter((word) => lineOf(word) === line && word.from >= starts[line] + label);
    if (!words.length) return null;
    let best = null;
    for (let page = 0; page < pages; page++) {
      const targets = await wordsOf(page);
      const found = match(words, pick(words), targets, anywhere(words));
      if (found && (!best || found.step < best.step || (found.step === best.step && found.score > best.score))) {
        best = { ...found, word: targets[found.index] };
      }
      if (best?.step === 0 && best.score >= 8) break; // it will not get better
    }
    return best?.word ?? null;
  }

  // The place in `after` of a place in `before`, the same text with one part of it edited.
  function moved(before, after, at) {
    const shorter = Math.min(before.length, after.length);
    let start = 0;
    while (start < shorter && before[start] === after[start]) start++;
    let end = 0;
    while (end < shorter - start && before.at(-1 - end) === after.at(-1 - end)) end++;
    if (at <= start) return at;
    if (at >= before.length - end) return at + after.length - before.length;
    return Math.min(at, after.length - end);
  }

  return { pageWords, sourceBlocks, toSource, toPage, moved, sourceWords };
});
