// The text of the preview: transparent text over a painted page, which the browser can select, copy, search and
// read out. It is made from the runs of the layout (`text` in viewer/src/lib.rs). `lines` and `joined` are plain
// functions, the rest works on the elements:
//
//   <div class="pdf-text">       a page
//     <div class="pdf-line"><span>One </span><span>word</span></div>
//     <div class="pdf-rest"></div><div class="pdf-stop"></div>     only while text is being selected, see watchSelection
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumTextLayer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- lines ----------

  const width = (line) => line.right - line.x;
  // the operators of MathML that are not seen, like the application of a function
  const INVISIBLE = /[\u2061-\u2064]/g;
  const BOX_ABOVE = 0.85; // of the font size, from the baseline
  const BOX_BELOW = 0.3;

  // The runs of a page -> its lines, in the order in which the text is read. A line has its box { x, top, right,
  // height }, the baseline `y`, the font size, `words` as { text, width } where each reaches to the next (with
  // `formula` if it is one), and what `joined` needs. `code` has the places of the blocks of code on the page,
  // { id, x, y, width, height, oneText }.
  function lines(runs, code = []) {
    const found = [];
    const withText = new Set(runs.filter((run) => !run.formula).map((run) => run.block));
    for (const unit of formulas(readingOrder(runs), withText)) {
      const line = found.at(-1);
      if (line && continues(line, unit)) {
        // a formula in a line does not make it higher
        if (line.formula && !unit.formula) Object.assign(line, { formula: false, y: unit.y, size: unit.size, top: unit.top, bottom: unit.bottom });
        line.words.push(...unit.words);
        line.right = Math.max(line.right, unit.right);
        line.x = Math.min(line.x, unit.x);
      } else {
        found.push({ ...unit, words: [...unit.words] });
      }
    }
    for (const line of found) line.code = code.find((box) => within(line, box));
    markForcedBreaks(found);
    closeGaps(found);
    return found.map(({ words, bottom, ...line }) => ({ ...line, height: bottom - line.top, words: stretched(words, line.right) }));
  }

  // The text is painted in the order of the document, except for the floats and the notes, which are painted before
  // the text around them: something that comes before them in the document is painted after them. They are put after
  // the text of the page. The numbers of list items, which are painted last, go to their items.
  function readingOrder(runs) {
    const blocks = [];
    for (const run of runs) {
      let block = blocks.at(-1);
      if (block?.id !== run.block) blocks.push((block = { id: run.block, slot: Infinity, label: run.role === "Lbl", runs: [] }));
      block.runs.push(run);
      block.slot = Math.min(block.slot, run.slot ?? Infinity);
    }
    const ordered = [];
    let left = blocks.filter((block) => !block.label);
    while (left.length) {
      let first = Infinity; // the first place in the document of what is painted later
      const early = new Set();
      for (const block of [...left].reverse()) {
        if (block.slot !== Infinity && block.slot > first) early.add(block);
        first = Math.min(first, block.slot);
      }
      ordered.push(...left.filter((block) => !early.has(block)));
      // again, because something with a position of its own (a letterhead) is painted after all of the text
      left = [...early];
      left.reverse();
    }
    for (const label of blocks.filter((block) => block.label)) {
      const items = ordered.filter((block) => block.slot > label.slot && block.slot !== Infinity);
      const item = items.reduce((best, block) => (block.slot < best.slot ? block : best), { slot: Infinity });
      ordered.splice(item.runs ? ordered.indexOf(item) : ordered.length, 0, label);
    }
    return ordered.flatMap((block) => block.runs);
  }

  // Runs with the box of their words. Those of a formula become one: its parts are above and below each other, and
  // selecting some of them makes little sense.
  function formulas(runs, withText) {
    const units = [];
    for (const run of runs) {
      const words = run.words.map(([text, x, w]) => ({ text: text.replace(INVISIBLE, ""), x, right: x + w, ...(run.formula && { formula: true }) }));
      const unit = {
        ...run,
        words,
        x: Math.min(...words.map((word) => word.x)),
        right: Math.max(...words.map((word) => word.right)),
        top: run.y - BOX_ABOVE * run.size,
        bottom: run.y + BOX_BELOW * run.size,
      };
      const last = units.at(-1);
      // a formula in the text can go on in the next line
      const broken = last && withText.has(run.block) && unit.x < last.right && Math.abs(run.y - last.y) > last.size;
      if (!run.formula || !last?.formula || last.block !== run.block || last.node !== run.node || broken) {
        units.push(unit);
        continue;
      }
      last.x = Math.min(last.x, unit.x);
      last.right = Math.max(last.right, unit.right);
      last.top = Math.min(last.top, unit.top);
      last.bottom = Math.max(last.bottom, unit.bottom);
      last.size = Math.max(last.size, unit.size);
      last.words = [{ text: last.words[0].text + words.map((word) => word.text).join(""), x: last.x, right: last.right, formula: true }];
    }
    return units;
  }

  const within = (line, box) => line.y > box.y && line.y < box.y + box.height && line.x > box.x - 1 && line.x < box.x + box.width;

  function continues(line, unit) {
    if (unit.block !== line.block) return false;
    const drop = Math.abs(unit.y - line.y) / line.size;
    return drop < 0.1 || (drop < 0.9 && unit.x > line.right - 0.3 * line.size); // the latter is a superscript
  }

  // Lines that follow each other closely meet in the middle.
  function closeGaps(all) {
    all.forEach((line, i) => {
      const next = all[i + 1];
      const gap = next?.top - line.bottom;
      if (!(gap > 0 && gap < line.size) || next.x > line.right || next.right < line.x) return;
      line.bottom += gap / 2;
      next.top -= gap / 2;
    });
  }

  // Each word reaches to the next one, so that a selection has no gaps. (The words are in the order of the text,
  // which is not that of their places if it runs from right to left.)
  function stretched(words, right) {
    const starts = words.map((word) => word.x).sort((a, b) => a - b);
    return words.map(({ text, x, formula }) => ({ text, ...(formula && { formula }), width: Math.max(0.1, (starts.find((start) => start > x) ?? right) - x) }));
  }

  // The text does not say whether a line ended because it was full: it was not if the first word of the next line
  // had room in it.
  function markForcedBreaks(all) {
    const widest = new Map();
    for (const line of all) widest.set(line.block, Math.max(widest.get(line.block) ?? 0, width(line)));
    all.forEach((line, i) => {
      const next = all[i + 1];
      if (next?.block !== line.block) return;
      const [word] = next.words;
      line.forced = Boolean(line.code?.oneText) || width(line) + (word.right - word.x) + line.size < 0.9 * widest.get(line.block);
    });
  }

  // ---------- copying ----------

  const ONE_LINE = new Set(["TD", "TH", "Lbl", "LBody", "LI"]); // no empty line between two of them
  const NO_SPACE = /(?:\S[-\u2010\u2013\u2014/]|[\u3000-\u9fff\uf900-\uffef])$/; // a dash and Chinese or Japanese

  // The text of a selection from that of its lines, [{ text, line }]: paragraphs are put together again.
  function joined(parts) {
    const used = withoutInterruptions(parts.filter(({ text }) => text));
    return used
      .map(({ text, line }, i) => (line.code ? text.replace(/\u00a0/g, " ") : text) + (i + 1 < used.length ? between(text, line, used[i + 1].line) : ""))
      .join("")
      .replace(/\u00ad/g, "");
  }

  // Puts the end of a paragraph, on the next page, next to its start: before the notes of the one page and the
  // figures at the top of the other.
  function withoutInterruptions(parts) {
    const ordered = [];
    parts.forEach((part, i) => {
      const { node, role, page } = part.line;
      const start = node === undefined ? -1 : ordered.findLastIndex(({ line }) => line.node === node);
      const goesOn = start >= 0 && ordered[start].line.page !== page && role !== "TH" && role !== "TD"; // (the head of a table is repeated)
      const inIt = start >= 0 && parts[i - 1].line.node === node;
      ordered.splice(goesOn || inIt ? start + 1 : ordered.length, 0, part);
    });
    return ordered;
  }

  function between(text, line, next) {
    const samePage = line.page === next.page;
    const sameParagraph = (samePage && line.block === next.block) || (line.node !== undefined && line.node === next.node);
    if (sameParagraph) {
      if (text.endsWith("\u00ad")) return ""; // hyphenated by the layout
      if (line.forced) return "\n";
      return NO_SPACE.test(text) || text.endsWith(" ") ? "" : " ";
    }
    const sameRow = samePage && next.x >= line.right && next.y > line.top && next.y < line.top + line.height;
    if (sameRow) return line.role === "Lbl" ? " " : "\t"; // the cells of a table, or an equation and its number
    if (line.code && line.code.id === next.code?.id) return "\n";
    return ONE_LINE.has(line.role) && ONE_LINE.has(next.role) ? "\n" : "\n\n";
  }

  // The text between the ends of `range`, or null if none of it is in a text layer.
  function selectedText(range) {
    const parts = [];
    for (const layer of layers) {
      if (!range.intersectsNode(layer)) continue;
      for (const element of layer.querySelectorAll(".pdf-line")) {
        if (!range.intersectsNode(element)) continue;
        const part = document.createRange();
        part.selectNodeContents(element);
        if (element.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
        if (element.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
        parts.push({ text: part.toString(), line: lineOf.get(element), element });
      }
    }
    // the layers are in the order in which the pages were seen
    parts.sort((a, b) => (a.line.page === b.line.page ? 0 : a.line.page - b.line.page));
    return parts.length ? joined(parts) : null;
  }

  // ---------- elements ----------

  // The text is laid out larger than it is, once, and scaled to the zoom: browsers do not make text smaller than
  // some size, and round the widths of small text.
  const LAYOUT_SCALE = 4;
  const layers = new Set(); // the layers that have text
  const lineOf = new WeakMap(); // the line of a .pdf-line

  const element = (className) => Object.assign(document.createElement("div"), { className });

  const setZoom = (layer, zoom) => layer.style.setProperty("--text-scale", zoom / LAYOUT_SCALE);

  // Fills the layer of a page, of the given size in CSS pixels, with its lines.
  function fill(layer, lines, page, [pageWidth, pageHeight]) {
    const px = (length) => `${length * LAYOUT_SCALE}px`;
    const percent = (part, whole) => `${(100 * part) / whole}%`;
    const spans = [];
    const elements = lines.map((line) => {
      const el = element("pdf-line");
      lineOf.set(el, { ...line, page });
      el.dir = "auto";
      const place = { left: percent(line.x, pageWidth), top: percent(line.top, pageHeight) };
      Object.assign(el.style, { ...place, height: px(line.height), lineHeight: px(line.height), fontSize: px(line.size) });
      for (const word of line.words) {
        const span = document.createElement("span");
        span.textContent = word.text;
        el.append(span);
        spans.push({ span, word });
      }
      return el;
    });
    layer.replaceChildren(...elements);
    layers.add(layer);

    // The font is not that of the document, so the letters are spaced to make each word as wide as it is painted.
    // All widths are read before any is changed, which would have the browser lay out the text again for each.
    const scale = elements.length ? elements[0].getBoundingClientRect().height / elements[0].offsetHeight : 0;
    if (!scale) return; // no text, or not shown
    const widths = spans.map(({ span }) => span.getBoundingClientRect().width / scale);
    spans.forEach(({ span, word }, i) => {
      const letters = [...word.text.replace(/\u00ad/g, "")].length || 1;
      span.style.letterSpacing = `${(word.width * LAYOUT_SCALE - widths[i]) / letters}px`;
    });
  }

  // Whether the selection reaches into a layer, or starts there.
  function selected(layer) {
    const selection = document.getSelection();
    return selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(layer);
  }

  function clear(layer) {
    layer.replaceChildren();
    layers.delete(layer);
  }

  // Between the lines and beside them there is nothing to select. A browser that finds the pointer there takes some
  // other place, often the start or the end of the page, so the selection would jump while it is dragged. Therefore
  // an element that fills the window is put below the text (.pdf-rest), next to the line where the selection ends
  // at the moment: the nearest text is then that line. (The way of pdf.js, which does it for each page.) WebKit
  // takes the text that follows, so that there has to be some (.pdf-stop) at the end of the line.
  function watchSelection() {
    const rest = element("pdf-rest");
    const stop = element("pdf-stop");
    stop.textContent = "\u200b";
    let pages = null;
    let timer = 0;
    // it is not in the box that scrolls, as far as the wheel is concerned
    const wheel = ({ ctrlKey, metaKey, deltaMode, deltaX, deltaY }) => {
      const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? window.innerHeight : 1;
      if (!ctrlKey && !metaKey) pages?.parentElement.scrollBy(deltaX * unit, deltaY * unit);
    };
    rest.addEventListener("wheel", wheel, { passive: true });
    const release = () => {
      clearTimeout(timer);
      rest.remove();
      stop.remove();
      pages?.classList.remove("selecting");
      pages = null;
    };
    let pressed = false;
    window.addEventListener("pointerdown", () => (pressed = true), { capture: true, passive: true });
    for (const type of ["pointerup", "pointercancel", "blur"]) {
      window.addEventListener(type, () => {
        pressed = false;
        release();
      });
    }
    document.addEventListener("selectionchange", () => {
      const selection = document.getSelection();
      const lineAt = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(".pdf-line");
      const anchor = lineAt(selection.anchorNode);
      if (!anchor) return release();
      const focus = lineAt(selection.focusNode);
      if (!focus) return; // in .pdf-stop
      const forward = focus === anchor || anchor.compareDocumentPosition(focus) & 4; // DOCUMENT_POSITION_FOLLOWING
      if (forward && rest.previousSibling !== focus) focus.after(rest, stop);
      if (!forward && rest.nextSibling !== focus) focus.before(rest), stop.remove();
      pages = focus.closest(".pages");
      pages.classList.add("selecting");
      // the handles of a selection on a touch screen, or the keyboard: the page does not see when that is over
      clearTimeout(timer);
      if (!pressed) timer = setTimeout(release, 400);
    });

    document.addEventListener("copy", (event) => {
      const selection = document.getSelection();
      if (selection.isCollapsed || !selection.rangeCount || event.target.closest?.("textarea, input")) return;
      const text = selectedText(selection.getRangeAt(0));
      if (text === null) return;
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
    });
  }

  return { lines, joined, selectedText, selected, setZoom, fill, clear, watchSelection };
});
