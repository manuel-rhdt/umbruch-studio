// A plain <textarea> as the editor, for touch screens.
//
// CodeMirror 5 keeps its own selection and only renders the lines in view, which on a phone breaks what
// the browser does itself: the selection handles, "Select all", the zoom the keyboard causes. A textarea
// does all of that natively. This is the small part of the CodeMirror interface that app.js uses
// (documents with `getValue`/`setValue`/`on("change")`, `swapDoc`, the scroll and line-height functions of
// the scroll sync and the outline).
//
// A textarea cannot colour its text. Under it lies a copy with a <div> per line (the layer), wrapped the same way
// and coloured with the modes of CodeMirror. The letters of the textarea are transparent; its caret and selection
// show. The copy also tells where each line is. Both are as high as the text and scroll together in one box. If the
// browser wraps the two differently, the layer is hidden and the textarea shows its text without colours.
(function (root) {
  "use strict";

  const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const MAX_LINE = 5000; // a longer line (an image as a data URL) is not coloured

  // Colours lines with a mode of CodeMirror. `lines` is the text; a line is given the state at its start, which it
  // changes into the state after it.
  function highlighter(CodeMirror, name) {
    const mode = CodeMirror.getMode({ indentUnit: 2, tabSize: 2 }, name);
    return {
      startState: () => CodeMirror.startState(mode),
      copyState: (state) => CodeMirror.copyState(mode, state),
      line(lines, index, state) {
        const text = lines[index];
        if (!text) {
          mode.blankLine?.(state);
          return "";
        }
        if (text.length > MAX_LINE) return escapeHtml(text);
        const ahead = { lookAhead: (n) => lines[index + n], baseToken: () => null };
        const stream = new CodeMirror.StringStream(text, 2, ahead);
        let html = "";
        while (!stream.eol()) {
          const style = mode.token(stream, state);
          const part = escapeHtml(stream.current());
          stream.start = stream.pos;
          html += style ? `<span class="${style.trim().split(/\s+/).map((word) => `cm-${word}`).join(" ")}">${part}</span>` : part;
        }
        return html;
      },
    };
  }

  // text that can be swapped into the editor; it keeps the scroll position it was left at. `mode` is one of CodeMirror.
  function Doc(text, mode) {
    const listeners = [];
    const doc = {
      value: String(text ?? ""),
      mode,
      scroll: 0,
      editor: null, // the editor that shows it, if one does
      getValue: () => doc.value,
      setValue(next) {
        doc.value = String(next);
        doc.editor?.shown(doc);
        doc.emit();
      },
      on(event, listener) {
        if (event === "change") listeners.push(listener);
      },
      emit() {
        for (const listener of listeners) listener(doc);
      },
    };
    return doc;
  }

  // options: { value, mode, onSave, onShow }
  function create(host, options = {}) {
    const area = document.createElement("textarea");
    area.className = "plain-editor";
    area.setAttribute("aria-label", "Editor");
    area.setAttribute("wrap", "soft");
    for (const name of ["autocomplete", "autocorrect", "autocapitalize", "spellcheck"]) {
      area.setAttribute(name, name === "autocomplete" || name === "autocorrect" || name === "autocapitalize" ? "off" : "false");
    }
    const layer = document.createElement("div");
    layer.className = "plain-editor-layer cm-s-default";
    layer.setAttribute("aria-hidden", "true");
    const sheet = document.createElement("div");
    sheet.className = "plain-editor-sheet";
    sheet.append(layer, area);
    const box = document.createElement("div");
    box.className = "plain-editor-box";
    box.append(sheet);
    host.append(box);

    let doc = Doc(options.value, options.mode);
    let tops = null; // the top of every line, and the end of the text
    let width = 0; // of the text area when it was last checked

    // ---- the coloured copy ----

    let lines = []; // the text in the layer
    let html = []; // and the HTML of its lines
    let colours = null; // the highlighter of the document
    let states = []; // the state of the mode at the start of the lines
    let done = 0; // lines before this one are coloured, and states[done] is known
    let timer = 0;

    function show(index, content) {
      if (html[index] === content) return;
      html[index] = content;
      layer.children[index].innerHTML = content || "\u200b"; // an empty line keeps its height
    }

    // Colours from `done` to the line `end`, or until the time is over
    function colour(end, until = Infinity) {
      while (done < end && performance.now() < until) {
        const state = colours.copyState(states[done]);
        show(done, colours.line(lines, done, state));
        states[++done] = state;
      }
    }
    function colourLater(delay) {
      clearTimeout(timer);
      if (colours && done < lines.length) {
        timer = setTimeout(() => {
          colour(lines.length, performance.now() + 8);
          colourLater(0);
        }, delay);
      }
    }

    // Brings the layer to the text of the document. Only the lines that changed are made again.
    function update() {
      const next = doc.value.split("\n");
      let start = 0;
      while (start < lines.length && start < next.length && lines[start] === next[start]) start++;
      let same = 0; // at the end
      while (same < lines.length - start && same < next.length - start &&
             lines[lines.length - 1 - same] === next[next.length - 1 - same]) same++;
      const changed = next.slice(start, next.length - same).map(escapeHtml);
      const template = document.createElement("template");
      template.innerHTML = changed.map((text) => `<div>${text || "\u200b"}</div>`).join("");
      const rows = layer.children;
      for (let n = lines.length - same - start; n > 0; n--) rows[start].remove();
      layer.insertBefore(template.content, rows[start] ?? null);
      html = html.slice(0, start).concat(changed, html.slice(html.length - same));
      lines = next;
      tops = null;
      // a line can depend on the next one (a heading that is underlined)
      done = Math.min(done, Math.max(0, start - 1));
      states.length = done + 1;
      if (colours && done >= start - 1) colour(next.length - same, performance.now() + 30);
      colourLater(120);
    }

    function showDoc() {
      const CodeMirror = root.CodeMirror;
      colours = CodeMirror && doc.mode ? highlighter(CodeMirror, doc.mode) : null;
      lines = [];
      html = [];
      layer.replaceChildren();
      done = 0;
      states = colours ? [colours.startState()] : [];
      area.value = doc.value;
      update();
      align();
    }

    // How much narrower the text of a textarea is than its box without the padding. Safari on iOS adds some padding
    // of its own that the style sheet cannot see.
    function measureInset() {
      const text = "0".repeat(12);
      const span = document.createElement("span");
      span.textContent = text;
      const line = document.createElement("div");
      line.className = "plain-editor-layer";
      line.style.cssText = "position: absolute; visibility: hidden; padding: 0; width: max-content;";
      line.append(span);
      const probe = area.cloneNode();
      probe.style.cssText = "position: absolute; visibility: hidden; padding: 0; height: 0; min-height: 0;";
      probe.value = text;
      sheet.append(line, probe);
      const needed = span.getBoundingClientRect().width;
      const oneLine = line.getBoundingClientRect().height * 1.5;
      let inset = 0;
      for (; inset <= 16; inset++) {
        probe.style.width = `${needed + inset + 0.5}px`;
        if (probe.scrollHeight < oneLine) break;
      }
      line.remove();
      probe.remove();
      return inset > 16 ? 0 : inset;
    }

    // Makes the layer as wide as the text of the textarea, and checks that both have the same height
    function align() {
      width = area.clientWidth;
      if (!width) return; // hidden
      tops = null;
      sheet.style.height = "";
      layer.style.setProperty("--inset", `${measureInset() / 2}px`);
      area.style.height = "0";
      const height = area.scrollHeight;
      area.style.height = "";
      const aligned = Math.abs(height - layer.offsetHeight) <= 2;
      box.classList.toggle("plain-editor-unaligned", !aligned);
      if (!aligned) sheet.style.height = `${height}px`;
    }
    // after an edit: as align(), but only if the textarea has more text than room
    const fit = () => {
      if (box.classList.contains("plain-editor-unaligned") || area.scrollHeight > area.clientHeight + 2) align();
    };

    // Scrolls to the caret after an edit: the browser does it before the box has grown
    function showCaret() {
      let at = area.selectionEnd;
      let index = 0;
      while (index < lines.length - 1 && at > lines[index].length) at -= lines[index++].length + 1;
      const row = layer.children[index];
      const range = document.createRange();
      range.selectNodeContents(row);
      const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        if (at <= node.length) {
          range.setStart(node, Math.max(0, Math.min(at, node.length) - 1));
          range.setEnd(node, at);
          break;
        }
        at -= node.length;
      }
      const caret = range.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      if (caret.bottom > view.bottom - 4) box.scrollTop += caret.bottom - view.bottom + 12;
      else if (caret.top < view.top + 4) box.scrollTop -= view.top - caret.top + 12;
    }

    function edited() {
      doc.value = area.value;
      update();
      fit();
      showCaret();
      doc.emit();
    }

    const editor = {
      getDoc: () => doc,
      // called by a document when it is changed from outside
      shown(changed) {
        if (changed !== doc) return;
        area.value = doc.value;
        update();
        fit();
      },
      swapDoc(next) {
        const old = doc;
        old.scroll = box.scrollTop;
        old.editor = null;
        doc = next;
        doc.editor = editor;
        showDoc();
        box.scrollTop = doc.scroll;
        return old;
      },
      setOption(name, value) {
        if (name === "readOnly") {
          area.readOnly = Boolean(value);
          box.classList.toggle("plain-editor-readonly", Boolean(value));
        }
      },
      refresh: align,
      replaceSelection(text) {
        area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
        edited();
      },
      focus: () => area.focus(),
      on(event, listener) {
        if (event === "scroll") box.addEventListener("scroll", listener, { passive: true });
      },
      getScrollInfo: () => ({
        left: box.scrollLeft,
        top: box.scrollTop,
        width: box.scrollWidth,
        height: box.scrollHeight,
        clientWidth: box.clientWidth,
        clientHeight: box.clientHeight,
      }),
      scrollTo(x, y) {
        if (x != null) box.scrollLeft = x;
        if (y != null) box.scrollTop = y;
      },
      lastLine: () => lineTops().length - 2,
      lineAtHeight(height) {
        const t = lineTops();
        let lo = 0;
        let hi = t.length - 2; // the last line
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (t[mid] <= height) lo = mid;
          else hi = mid - 1;
        }
        return lo;
      },
      heightAtLine(line) {
        const t = lineTops();
        return t[Math.min(t.length - 1, Math.max(0, line))];
      },
      setCursor({ line, ch = 0 }) {
        const at = Math.min(lines.length - 1, Math.max(0, line));
        let offset = 0;
        for (let i = 0; i < at; i++) offset += lines[i].length + 1;
        offset += Math.min(ch, lines[at].length);
        area.setSelectionRange(offset, offset);
      },
      getCursor() {
        const before = doc.value.slice(0, area.selectionStart).split("\n");
        return { line: before.length - 1, ch: before.at(-1).length };
      },
      // Marks some text for a while, if the coloured copy is shown
      mark(from, to, ms) {
        const before = doc.value.slice(0, from).split("\n");
        const row = layer.children[before.length - 1];
        let at = before.at(-1).length;
        const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode()) {
          if (at < node.length) {
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, Math.min(node.length, at + Math.max(1, to - from)));
            const word = document.createElement("span");
            word.className = "jump-mark";
            range.surroundContents(word);
            break;
          }
          at -= node.length;
        }
        setTimeout(() => {
          const index = [...layer.children].indexOf(row);
          if (index < 0) return; // edited
          row.innerHTML = html[index] || "\u200b";
        }, ms);
      },
      scrollIntoView({ line }, margin = 0) {
        box.scrollTop = Math.max(0, editor.heightAtLine(line) - margin);
      },
    };
    doc.editor = editor;

    function lineTops() {
      if (tops) return tops;
      const result = Array.from(layer.children, (row) => row.offsetTop);
      const last = layer.lastElementChild;
      result.push(last.offsetTop + last.offsetHeight);
      // a hidden editor has no width, so nothing is known: not kept
      tops = area.clientWidth ? result : null;
      return result;
    }

    showDoc();
    area.addEventListener("input", edited);
    new ResizeObserver(() => {
      if (area.clientWidth !== width) align();
    }).observe(box);
    area.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && (event.key === "s" || event.key === "Enter")) {
        event.preventDefault();
        if (event.shiftKey && event.key === "Enter") options.onShow?.();
        else options.onSave?.();
      } else if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !area.readOnly) {
        event.preventDefault();
        if (!document.execCommand("insertText", false, "  ")) {
          area.setRangeText("  ", area.selectionStart, area.selectionEnd, "end");
          area.dispatchEvent(new Event("input"));
        }
      }
    });
    return editor;
  }

  const api = { create, Doc, highlighter };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HeliumPlainEditor = api;
})(typeof self !== "undefined" ? self : this);
