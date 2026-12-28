// Markdown (markdown-it) with TeX math (Temml -> MathML), producing the HTML that helium renders.
//
// Besides CommonMark it understands the Pandoc extensions that give a document structure a style sheet
// can work with (as Pandoc and Quarto write them):
//
//   ---\ntitle: ...\n---        YAML front matter: title, subtitle, author, date, abstract, lang and
//                               any other field; rendered as <header> (see renderDocument)
//   ## Heading {#sec-intro}     attributes {#id .class key=value} on blocks and inline elements
//   ::: {.theorem #thm-x}       fenced divs (classes, id, attributes), which nest with longer fences
//   [text]{.smallcaps}          bracketed spans
//   ![A caption](a.png)         an image that is a paragraph of its own: a <figure> (see figures)
//   $$ x $$ {#eq-x}             a labelled equation: <div class="equation" id="eq-x">
//   # Heading                   a section like ##, if the title is in the front matter (see sectionLevels)
//   ::: {#refs}                 the place of the bibliography (see placeBibliography)
//   ## Heading {.appendix}      an appendix, which has a letter (see appendices)
//   @thm-x                      a cross-reference to the element with that id (see xrefs below)
//   text[^1] / [^1]: note       native paged-media footnotes
//   Term\n: definition          definition lists
//
// Works in the browser (globals, exposed as `HeliumMarkdown`) and in Node (`require`), so it can be
// unit-tested.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const codeMirror = require("codemirror/addon/runmode/runmode.node.js");
    // (one by one, for the bundle of worker/)
    require("codemirror/mode/xml/xml.js");
    require("codemirror/mode/javascript/javascript.js");
    require("codemirror/mode/css/css.js");
    require("codemirror/mode/htmlmixed/htmlmixed.js");
    require("codemirror/mode/python/python.js");
    require("codemirror/mode/shell/shell.js");
    require("codemirror/mode/clike/clike.js");
    module.exports = factory(
      require("markdown-it"),
      require("temml"),
      require("js-yaml"),
      require("markdown-it-attrs"),
      require("markdown-it-container"),
      require("markdown-it-footnote"),
      require("markdown-it-deflist"),
      codeMirror,
    );
  } else {
    root.HeliumMarkdown = factory(
      root.markdownit,
      root.temml,
      root.jsyaml,
      root.markdownItAttrs,
      root.markdownitContainer,
      root.markdownitFootnote,
      root.markdownitDeflist,
      root.CodeMirror,
    );
  }
})(typeof self !== "undefined" ? self : this, function (markdownit, temml, yaml, attrsPlugin, containerPlugin, footnotePlugin, deflistPlugin, codeMirror) {
  "use strict";

  const DOLLAR = 0x24;
  const BACKSLASH = 0x5c;

  function isEscaped(src, index) {
    let backslashes = 0;
    while (index - 1 - backslashes >= 0 && src.charCodeAt(index - 1 - backslashes) === BACKSLASH) backslashes++;
    return backslashes % 2 === 1;
  }

  // $x^2$ is inline math and $$x^2$$ inline display math. Like pandoc, the opening $ must be followed
  // and the closing $ preceded by a non-space, and the closing $ must not be followed by a digit, so
  // that "costs $5 and $6" stays text.
  function mathInline(state, silent) {
    const src = state.src;
    const pos = state.pos;
    if (src.charCodeAt(pos) !== DOLLAR) return false;

    const marker = src.charCodeAt(pos + 1) === DOLLAR ? 2 : 1;
    const start = pos + marker;
    if (start >= state.posMax) return false;
    if (marker === 1 && /\s/.test(src[start])) return false;

    let end = -1;
    for (let i = src.indexOf("$", start); i !== -1 && i < state.posMax; i = src.indexOf("$", i + 1)) {
      if (isEscaped(src, i)) continue;
      if (marker === 2 && src.charCodeAt(i + 1) !== DOLLAR) continue;
      end = i;
      break;
    }
    if (end === -1 || end === start) return false;
    if (marker === 1 && (/\s/.test(src[end - 1]) || /\d/.test(src[end + 1] ?? ""))) return false;

    if (!silent) {
      const token = state.push("math_inline", "math", 0);
      token.content = src.slice(start, end);
      token.markup = "$".repeat(marker);
      token.meta = { display: marker === 2, line: src.slice(0, pos).split("\n").length - 1 }; // of the paragraph; mathLines makes it one of the document
    }
    state.pos = end + marker;
    return true;
  }

  // \label{name} in TeX (not the end of a line break `\\`, which is followed by a label as text)
  const MATH_LABEL = /(?<!\\)\\label\{([A-Za-z][\w:.-]*)\}/g;

  // A line starting with $$ opens display math that ends at the next line ending with $$
  // (which may be the same line).
  function mathBlock(state, startLine, endLine, silent) {
    if (state.sCount[startLine] - state.blkIndent >= 4) return false;
    const lineText = (line) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);

    const first = lineText(startLine);
    if (!first.startsWith("$$")) return false;

    const lines = [];
    let nextLine = startLine;
    let found = false;
    let text = first.slice(2);
    let label = null;
    for (;;) {
      let trimmed = text.trimEnd();
      // a label after the closing $$: $$ ... $$ {#eq-name}
      const labelled = trimmed.match(/\$\$\s*\{#([A-Za-z][\w:.-]*)\}$/);
      if (labelled && !isEscaped(trimmed, labelled.index)) {
        label = labelled[1];
        trimmed = trimmed.slice(0, labelled.index + 2);
      }
      if (trimmed.endsWith("$$") && !isEscaped(trimmed, trimmed.length - 2)) {
        lines.push(trimmed.slice(0, -2));
        found = true;
        break;
      }
      label = null;
      lines.push(text);
      if (++nextLine >= endLine) break;
      text = lineText(nextLine);
    }
    if (!found) return false;
    if (silent) return true;

    state.line = nextLine + 1;
    const token = state.push("math_block", "math", 0);
    token.block = true;
    // `\label{eq:gauss}` in the math names the equation as `{#eq:gauss}` after it does; the first label
    // is the equation's id (an explicit {#id} wins) and all of them are removed from the TeX
    let content = lines.join("\n").trim();
    const labels = [...content.matchAll(MATH_LABEL)];
    if (labels.length) {
      label ??= labels[0][1];
      content = content.replace(MATH_LABEL, "").replace(/[ \t]+$/gm, "").trim();
    }
    token.content = content;
    token.markup = "$$";
    token.meta = { id: label };
    token.map = [startLine, state.line];
    return true;
  }

  function mathPlugin(md) {
    md.inline.ruler.after("escape", "math_inline", mathInline);
    md.block.ruler.before("fence", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });
    md.core.ruler.push("math_lines", mathLines);
    md.renderer.rules.math_inline = (tokens, index, options, env) => renderMath(tokens[index].content, tokens[index].meta.display, env, tokens[index].meta.line);
    md.renderer.rules.math_block = (tokens, index, options, env) => {
      const math = renderMath(tokens[index].content, true, env, tokens[index].map && tokens[index].map[0] + 1);
      if (!math) return ""; // only definitions
      const id = tokens[index].meta?.id;
      const tag = env.inFootnote ? "span" : "div";
      return id ? `<${tag} class="equation" id="${escapeHtml(id)}">${math}</${tag}>\n` : `${math}\n`;
    };
  }

  // the line of each formula in a paragraph, for the messages about errors
  function mathLines(state) {
    let start = 0;
    for (const token of state.tokens) {
      if (token.map) start = token.map[0];
      for (const child of token.children ?? []) if (child.type === "math_inline") child.meta.line += start + 1;
    }
  }

  // The macros of a document: `table` as Temml takes them, and `sources`, the first definition
  // of each name as TeX (plain data), for the title block.
  function macroSet(sources = []) {
    const macros = { table: {}, sources: [] };
    for (const source of sources) defineMacro(macros, source);
    return macros;
  }

  // Adds a definition; false if Temml cannot read it. As in MathJax, \newcommand may define a name again: Temml has
  // names of its own that LaTeX does not have (\R, for example), and it would refuse those.
  function defineMacro(macros, source) {
    for (const tex of [source, source.replace(/^\\newcommand/, "\\renewcommand")]) {
      try {
        const defined = temml.definePreamble(tex, { displayMode: true });
        if (Object.keys(defined).some((name) => !Object.hasOwn(macros.table, name))) macros.sources.push(source);
        Object.assign(macros.table, defined);
        return true;
      } catch {
        // tried as \renewcommand, then left to the formula, which shows the error
      }
    }
    return false;
  }

  const MACRO_NAME = String.raw`(\\(?:[A-Za-z]+|[^A-Za-z\s]))`;
  const COMMAND = new RegExp(String.raw`^\\(newcommand|renewcommand|providecommand|DeclareMathOperator)(\*?)\s*(?:\{\s*${MACRO_NAME}\s*\}|${MACRO_NAME})\s*(\[\d\])?\s*(?=\{)`);
  const DEF = new RegExp(String.raw`^\\g?def\s*${MACRO_NAME}[^{}]*(?=\{)`);

  // the end of the group in braces that starts at `start`, or -1
  function groupEnd(tex, start) {
    let depth = 0;
    for (let i = start; i < tex.length; i++) {
      if (tex[i] === "\\") i++;
      else if (tex[i] === "{") depth++;
      else if (tex[i] === "}" && --depth === 0) return i + 1;
    }
    return -1;
  }

  // Takes the definitions at the start of a formula into `macros` and returns the rest of the formula.
  function takeDefinitions(tex, macros) {
    for (;;) {
      const rest = tex.replace(/^(?:\s|%.*)+/, "");
      const command = rest.match(COMMAND);
      const head = command ?? rest.match(DEF);
      const end = head ? groupEnd(rest, head[0].length) : -1;
      if (end < 0) return tex;
      const body = rest.slice(head[0].length, end);
      let source = rest.slice(0, end);
      if (command) {
        const [, kind, star, braced, bare, count = ""] = command;
        const name = braced ?? bare;
        if (kind === "providecommand" && Object.hasOwn(macros.table, name)) source = "";
        else if (kind === "DeclareMathOperator") source = `\\newcommand{${name}}{\\operatorname${star}${body}}`;
        // the name may be one of this document, which Temml does not know here
        else source = `\\${kind === "providecommand" ? kind : "newcommand"}{${name}}${count}${body}`;
      }
      if (source && !defineMacro(macros, source)) return tex;
      tex = rest.slice(end);
    }
  }

  // What is wrong with a formula that Temml has rendered with an error in it, or null
  function mathError(tex, options) {
    try {
      temml.renderToString(tex, { ...options, macros: { ...options.macros }, throwOnError: true });
      return null;
    } catch (error) {
      return error.message.split(/ at (?:position \d+|end of input): /)[0].trim();
    }
  }

  // The MathML of a formula, "" if it has only definitions. They hold for the formulas after it, in `env.macros`.
  // Errors are added to `env.mathErrors`.
  function renderMath(tex, display, env = {}, line) {
    const macros = env.macros ?? macroSet();
    const formula = takeDefinitions(tex, macros);
    if (formula !== tex && !formula.trim()) return "";
    const options = { displayMode: display, throwOnError: false, macros: { ...macros.table } };
    const mathml = temml.renderToString(formula, options);
    if (env.mathErrors && /class="temml-error"|color:#b22222/.test(mathml)) {
      const error = mathError(formula, { ...options, macros: macros.table });
      if (error) env.mathErrors.add(`math: ${error} (${env.mathPlace ?? `line ${line}`})`);
    }
    // helium styles math by its display attribute, which Temml leaves off inline math, and it cannot
    // parse the `display:block math` that Temml puts in a style attribute.
    return mathml.replace(/^<math\b[^>]*>/, (tag) => {
      tag = tag.replace(/\sstyle="[^"]*"/, "");
      return display ? tag : tag.replace("<math", '<math display="inline"');
    });
  }

  // helium collapses white space in <pre> (it cannot parse `white-space: pre`), so code blocks are
  // written as one block per line with runs of spaces made non-breaking.
  const escapeHtml = (text) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const codeModes = new Map([
    ["js", "javascript"], ["javascript", "javascript"], ["jsx", "text/jsx"],
    ["ts", "text/typescript"], ["typescript", "text/typescript"], ["tsx", "text/typescript-jsx"],
    ["json", "application/json"], ["html", "htmlmixed"], ["xml", "xml"], ["css", "css"],
    ["py", "python"], ["python", "python"], ["sh", "shell"], ["bash", "shell"], ["shell", "shell"],
    ["c", "text/x-csrc"], ["cpp", "text/x-c++src"], ["c++", "text/x-c++src"], ["java", "text/x-java"],
  ]);

  function codeText(text, line, column) {
    return text.replace(/ +|[^ ]+/g, (part, offset) => {
      const start = column + offset;
      if (part[0] !== " ") return escapeHtml(part);
      return start === 0 || part.length > 1 || line[start - 1] === " " || line[start + 1] === " "
        ? "&#160;".repeat(part.length) : part;
    });
  }

  function codeBlock(code, info, inFootnote) {
    const label = info.trim().split(/\s+/, 1)[0].toLowerCase();
    const language = /^[\w+-]+$/.test(label) ? label : "";
    const mode = codeModes.get(language);
    const text = code.replace(/\n$/, "").replace(/\t/g, "    ");
    const lines = text.split("\n");
    const colored = Array.from({ length: lines.length }, () => "");
    if (mode && codeMirror?.runMode) {
      codeMirror.runMode(text, mode, (part, style, row, column) => {
        if (row === undefined) return; // the line separator
        const html = codeText(part, lines[row], column);
        const classes = style?.match(/[\w-]+/g)?.map((name) => `syntax-${name}`).join(" ");
        colored[row] += classes ? `<span class="${classes}">${html}</span>` : html;
      });
    }
    const tag = inFootnote ? "span" : "div";
    const rowClass = inFootnote ? ' class="footnote-block"' : "";
    const rows = lines.map((line, i) => `<${tag}${rowClass}>${colored[i] || codeText(line, line, 0) || "&#160;"}</${tag}>`);
    return `<${tag} class="codeblock${language ? ` language-${language}` : ""}${inFootnote ? " footnote-block" : ""}">${rows.join("")}</${tag}>\n`;
  }

  // ---------- Pandoc extensions ----------

  // Attributes as Pandoc writes them: {#id .class key=value key="value with spaces"}, or bare words
  // (`::: note` is a div of the class note).
  function parseAttributes(text) {
    const result = { id: null, classes: [], attrs: [] };
    const re = /#([^\s#.{}="']+)|\.([^\s#.{}="']+)|([A-Za-z_][\w:.-]*)=(?:"([^"]*)"|'([^']*)'|([^\s{}]+))|([A-Za-z_][\w-]*)/g;
    for (const m of text.matchAll(re)) {
      if (m[1]) result.id = m[1];
      else if (m[2] || m[7]) result.classes.push(m[2] || m[7]);
      else if (m[3]) result.attrs.push([m[3], m[4] ?? m[5] ?? m[6]]);
    }
    return result;
  }

  // the text after the colons of a fenced div: `note`, `{.note #id}`, `note {#id}`, trailing colons
  function fencedDivInfo(info) {
    return parseAttributes(info.replace(/:+\s*$/, "").replace(/[{}]/g, " "));
  }

  // Bracketed spans, [text]{.class}: the span here, its attributes from markdown-it-attrs. From
  // markdown-it-bracketed-spans (MIT, mb21), which has no browser build.
  function bracketedSpan(state) {
    if (state.src.charCodeAt(state.pos) !== 0x5b) return false;
    const labelStart = state.pos + 1;
    const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos, false);
    if (labelEnd < 0) return false;
    const tokens = state.tokens;
    const last = tokens[tokens.length - 1];
    if (
      (tokens.length === 0 && state.level > 0) ||
      (last && ((last.nesting < 1 && last.level !== state.level) || (last.nesting > 0 && last.level >= state.level)))
    ) {
      return false;
    }
    const pos = labelEnd + 1;
    if (pos >= state.posMax || state.src.charCodeAt(pos) !== 0x7b) return false;
    const max = state.posMax;
    state.pos = labelStart;
    state.posMax = labelEnd;
    state.push("span_open", "span", 1);
    state.md.inline.tokenize(state);
    state.push("span_close", "span", -1);
    state.pos = pos;
    state.posMax = max;
    return true;
  }

  // Cross-references in the manner of Quarto: @fig-x, @tbl-x, @eq-x, @sec-x, @thm-x, ... become
  //   <a class="xref xref-thm" href="#thm-x"><span class="xref-id">thm-x</span></a>
  // (xref-level-<n> for a heading, xref-appendix for what is in an appendix, xref-missing if there is no such id), and the style sheet writes
  // the text with target-counter(). The prefix is the kind of the element, as in Quarto.
  const XREF_KINDS = ["fig", "tbl", "eq", "sec", "thm", "lem", "cor", "prp", "cnj", "def", "exm", "exr"];
  const XREF = new RegExp(`^@((?:${XREF_KINDS.join("|")})[-:][\\w:.-]*[\\w])`);
  function crossReference(state, silent) {
    if (state.src.charCodeAt(state.pos) !== 0x40) return false;
    if (state.pos > 0 && /[\w@.-]/.test(state.src[state.pos - 1])) return false; // ada@sec-x.org
    const m = state.src.slice(state.pos, state.posMax).match(XREF);
    if (!m || state.env.citations?.has(m[1])) return false; // a key of the bibliography is a citation
    if (!silent) state.push("xref", "a", 0).meta = { id: m[1] };
    state.pos += m[0].length;
    return true;
  }

  const CITE_KEY = "[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_.:/+-]*[\\p{L}\\p{N}_])?";
  const citeItem = new RegExp(`^(-?)@(${CITE_KEY})(?:\\s*,\\s*(?:(?:pp?\\.)\\s*)?([0-9][0-9–—, -]*))?$`, "u");
  const bareCite = new RegExp(`^@(${CITE_KEY})`, "u");

  function citation(state, silent) {
    const context = state.env.citations;
    if (!context || state.linkLevel) return false;
    const source = state.src.slice(state.pos, state.posMax);
    let items;
    let raw;
    if (source.startsWith("[")) {
      const cluster = source.match(/^\[(-?@[^\[\]\n]+)\]/);
      if (!cluster) return false;
      raw = cluster[0];
      items = cluster[1].split(";").map((part) => {
        const match = part.trim().match(citeItem);
        if (!match) return null;
        const [, suppress, id, locator] = match;
        return { id, ...(locator ? { label: "page", locator: locator.trim() } : {}), ...(suppress ? { "suppress-author": true } : {}) };
      });
      if (items.some((item) => !item)) return false;
      if (items.length === 1 && !context.has(items[0].id) && XREF.test(`@${items[0].id}`)) return false;
    } else {
      if (context.noteStyle || !source.startsWith("@") || /[\p{L}\p{N}_@.\[-]/u.test(state.src[state.pos - 1] ?? "")) return false;
      const match = source.match(bareCite);
      if (!match || !context.has(match[1])) return false;
      [raw] = match;
      items = [{ id: match[1] }];
    }
    if (!silent) state.push("citation", "span", 0).meta = { items, raw };
    state.pos += raw.length;
    return true;
  }

  // The sections of the text are <h2>, since the title is the <h1>. A document can write them as `##` or, as usual
  // with Pandoc, as `#`: then every heading goes one level down. `#` is a section if the title is in the front
  // matter or if there are several; a single `#` without such a title is the title of the document and stays.
  function sectionLevels(state) {
    if (!state.env.isText) return;
    const headings = state.tokens.filter((token) => /^heading_(open|close)$/.test(token.type));
    const top = headings.filter((token) => token.type === "heading_open" && token.tag === "h1").length;
    if (!(top > 1 || (top === 1 && state.env.hasTitle))) return;
    for (const token of headings) token.tag = `h${Math.min(Number(token.tag.slice(1)) + 1, 6)}`;
  }

  // An appendix, a section of the top level with the class `appendix`, becomes an element with everything up to the
  // next such heading: <section class="appendix">. In it the style sheet writes a letter for the number of the section.
  function appendices(state) {
    if (!state.env.isText) return;
    const tokens = [];
    let open = false;
    const add = (nesting) => {
      const token = new state.Token(nesting === 1 ? "appendix_open" : "appendix_close", "section", nesting);
      token.block = true;
      if (nesting === 1) token.attrs = [["class", "appendix"], ["role", "doc-appendix"]];
      tokens.push(token);
      open = nesting === 1;
    };
    for (const token of state.tokens) {
      // the notes are after the text here (see native_footnotes)
      if (token.type === "footnote_block_open" && open) add(-1);
      if (token.type === "heading_open" && token.level === 0 && /^h[12]$/.test(token.tag)) {
        if (open) add(-1);
        if (token.tag === "h2" && /(^| )appendix( |$)/.test(token.attrGet("class") ?? "")) add(1);
      }
      tokens.push(token);
    }
    if (open) add(-1);
    state.tokens = tokens;
  }

  const tagOf = (token) => token.tag + (/(^| )unnumbered( |$)/.test(token.attrGet("class") ?? "") ? ".unnumbered" : "");

  // the ids of the document, with the tag of their element (h2.unnumbered for a section without a number, and
  // div.appendix for what is in an appendix), for the cross-references
  // (plus `env.knownIds`, the ids of the text, when the front matter is rendered on its own)
  function collectIds(state) {
    const ids = new Map(state.env.knownIds ?? []);
    let appendix = "";
    const visit = (tokens) => {
      for (const token of tokens) {
        if (token.type === "appendix_open") appendix = ".appendix";
        else if (token.type === "appendix_close") appendix = "";
        const id = token.type === "math_block" ? token.meta?.id : token.nesting === 1 ? token.attrGet("id") : null;
        if (id && !ids.has(id)) ids.set(id, (token.type === "math_block" ? "div" : tagOf(token)) + appendix);
        if (token.children) visit(token.children);
      }
    };
    visit(state.tokens);
    state.env.ids = ids;
    if (state.env.isText) headingIds(state.tokens, ids);
  }

  // An id that is not taken, made from a text as Pandoc does it: "Main result!" becomes main-result
  function freeId(text, ids) {
    const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_.-]/gu, "").trim().replace(/\s+/g, "-").replace(/^[^\p{L}]+/u, "") || "section";
    let id = base;
    for (let n = 1; ids.has(id); n++) id = `${base}-${n}`;
    return id;
  }
  // The headings of the text that have no id get one, for the table of contents
  function headingIds(tokens, ids) {
    let appendix = "";
    tokens.forEach((token, i) => {
      if (token.type === "appendix_open") appendix = ".appendix";
      else if (token.type === "appendix_close") appendix = "";
      if (token.type !== "heading_open" || token.attrGet("id")) return;
      const text = tokens[i + 1].children.filter(({ type }) => type === "text" || type === "code_inline").map(({ content }) => content).join("");
      const id = freeId(text, ids);
      token.attrSet("id", id);
      ids.set(id, tagOf(token) + appendix);
    });
  }

  // the ids that cross-references of the text or the abstract point to and that do not exist
  function missingTargets(tokens, env, abstract) {
    const missing = new Set();
    const visit = (list, ids) => {
      for (const token of list) {
        if (token.type === "xref" && !ids?.has(token.meta.id)) missing.add(token.meta.id);
        if (token.children) visit(token.children, ids);
      }
    };
    if (abstract != null) {
      const abstractEnv = { citations: env.citations, knownIds: env.ids };
      visit(md.parse(abstract, abstractEnv), abstractEnv.ids);
    }
    visit(tokens, env.ids);
    for (const note of env.nativeFootnotes?.values() ?? []) visit(note, env.ids);
    return [...missing];
  }

  const isRefs = (token) => token.type === "container_div_open" && token.attrGet("id") === "refs";

  // A fenced div starts with an empty <span class="head"> in its first paragraph (with the div's title),
  // which style sheets use for run-in labels: `.theorem .head::before { content: "Theorem " counter(...) }`.
  // (attr() only reads the element's own attributes, so the label cannot be made from the div.)
  function divHeads(state) {
    const tokens = state.tokens;
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (tokens[i].type !== "container_div_open" || isRefs(tokens[i])) continue; // the bibliography has no label
      const title = tokens[i].attrGet("title");
      const span = `<span class="head"${title != null ? ` title="${escapeHtml(title)}"` : ""}></span>`;
      const next = tokens[i + 1];
      if (next?.type === "paragraph_open" && tokens[i + 2]?.type === "inline") {
        const html = new state.Token("html_inline", "", 0);
        html.content = span;
        tokens[i + 2].children.unshift(html);
      } else {
        const block = new state.Token("html_block", "", 0);
        block.content = `<p class="head-only">${span}</p>\n`;
        tokens.splice(i + 1, 0, block);
      }
    }
  }

  // Figures. An image with a caption that is a paragraph of its own becomes one, as in Pandoc:
  // `![A caption](a.png){#fig-a width=60%}` is <figure class="figure" id="fig-a"><img width="60%"><figcaption>A caption.
  // In a tight list, in a note and with a backslash after it, it stays an image in a paragraph. In `::: figure` the last
  // paragraph is the caption, or the text of the image if there is nothing else.
  const isLoneImage = (inline) => inline?.type === "inline" && inline.children.length === 1 && inline.children[0].type === "image";
  function figures(state) {
    const out = [];
    const open = []; // the fenced divs and notes around a token: { token, kind, at, last }
    const captionOf = (inline, level) => {
      const image = inline.children[0];
      image.meta = { ...image.meta, alt: image.attrGet("alt") || textOf(image.children) };
      const token = (type, tag, nesting, more) => Object.assign(new state.Token(type, tag, nesting), { block: true, level }, more);
      return [
        token("figcaption_open", "figcaption", 1),
        token("inline", "", 0, { content: image.content, children: image.children, map: inline.map, level: level + 1 }),
        token("figcaption_close", "figcaption", -1),
      ];
    };
    const { tokens } = state;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const inside = open.at(-1);
      if (token.type === "container_div_open") {
        const isFigure = [...fencedDivInfo(token.info).classes, ...(token.attrGet("class") ?? "").split(/\s+/)].includes("figure");
        if (isFigure) token.meta = { ...token.meta, tag: "figure" };
        open.push({ token, kind: isFigure ? "figure" : "div", at: out.length });
      } else if (token.type === "container_div_close") {
        const { token: start, kind, at } = open.pop();
        if (kind === "figure") {
          token.meta = { ...token.meta, tag: "figure" };
          let from = out.length - 1;
          while (from > at && !(out[from].type === "paragraph_open" && out[from].level === start.level + 1)) from--;
          const last = out[from + 1];
          if (from > at && out.at(-1).type === "paragraph_close") {
            if (isLoneImage(last)) {
              if (from === at + 1 && last.children[0].children.length) out.push(...captionOf(last, start.level + 1));
            } else if (from > at + 1) {
              Object.assign(out[from], { type: "figcaption_open", tag: "figcaption" });
              Object.assign(out.at(-1), { type: "figcaption_close", tag: "figcaption" });
            }
          }
        }
      } else if (token.type === "footnote_open") open.push({ token, kind: "note" });
      else if (token.type === "footnote_close") open.pop();

      const inline = tokens[i + 1];
      if (token.type === "paragraph_open" && inline?.children?.length === 2 && inline.children[0].type === "image" && inline.children[1].type === "text" && inline.children[1].content === "\\") {
        inline.children.pop(); // Pandoc's way to say that it is no figure
      } else if (token.type === "paragraph_open" && !token.hidden && isLoneImage(inline) && inline.children[0].children.length && !open.some(({ kind }) => kind !== "div")) {
        const image = inline.children[0];
        const id = image.attrGet("id");
        if (id != null) image.attrs = image.attrs.filter(([name]) => name !== "id");
        Object.assign(token, { type: "figure_open", tag: "figure" });
        token.attrSet("class", "figure");
        if (id != null) token.attrSet("id", id);
        out.push(token, inline, ...captionOf(inline, token.level + 1), Object.assign(tokens[i + 2], { type: "figure_close", tag: "figure" }));
        i += 2;
        continue;
      }
      out.push(token);
    }
    state.tokens = out;
  }

  // The cells of tables with a word that may be wider than its column, such as an address, get a class (see blocks.js)
  function longWords(state) {
    state.tokens.forEach((token, i) => {
      if ((token.type === "td_open" || token.type === "th_open") && /\S{25}/.test(textOf(state.tokens[i + 1].children ?? []))) token.attrJoin("class", "long-word");
    });
  }

  // the text of inline tokens without the markup (of math its TeX source)
  function textOf(children) {
    return children.map((token) => (
      ["text", "code_inline", "math_inline", "image"].includes(token.type) ? token.content
        : token.type === "softbreak" || token.type === "hardbreak" ? " "
        : token.children ? textOf(token.children) : "")).join("");
  }

  const md = markdownit({ html: true, linkify: true, typographer: true });
  md.use(mathPlugin);
  const renderImage = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const src = env.resolveImage?.(token.attrGet("src"));
    if (src) token.attrSet("src", src);
    // `{alt="..."}` instead of the text in the brackets, which markdown-it puts there when it renders
    const alt = token.meta?.alt ?? token.attrGet("alt");
    if (!alt) return renderImage(tokens, index, options, env, self);
    token.attrSet("alt", alt);
    return self.renderToken(tokens, index, options);
  };
  md.renderer.rules.fence = (tokens, index, options, env) => {
    const token = tokens[index];
    const languageClass = token.attrGet("class")?.split(/\s+/).find((name) => codeModes.has(name));
    return codeBlock(token.content, token.info.trim() || languageClass || "", env.inFootnote);
  };
  md.renderer.rules.code_block = (tokens, index, options, env) => codeBlock(tokens[index].content, "", env.inFootnote);

  md.use(containerPlugin, "div", {
    marker: ":",
    validate: (params) => params.trim().length > 0,
    render(tokens, index, options, env, self) {
      const token = tokens[index];
      if (token.nesting === 1) {
        const { id, classes, attrs } = fencedDivInfo(token.info);
        if (id) token.attrSet("id", id);
        if (classes.length) token.attrSet("class", classes.join(" "));
        for (const [name, value] of attrs) token.attrSet(name, value);
        token.tag = env.inFootnote ? "span" : token.meta?.tag ?? "div";
        if (env.inFootnote) token.attrJoin("class", "footnote-block");
        return `${self.renderToken(tokens, index, options)}`;
      }
      return `</${env.inFootnote ? "span" : token.meta?.tag ?? "div"}>\n`;
    },
  });
  md.core.ruler.push("div_heads", divHeads);
  md.inline.ruler.push("bracketed_span", bracketedSpan);
  md.inline.ruler.after("escape", "xref", crossReference);
  md.inline.ruler.after("image", "citation", citation);
  md.use(footnotePlugin);
  md.use(deflistPlugin);
  md.use(attrsPlugin, { leftDelimiter: "{", rightDelimiter: "}", allowedAttributes: [] });
  md.core.ruler.after("curly_attributes", "figures", figures);
  md.core.ruler.push("long_words", longWords);
  md.core.ruler.push("section_levels", sectionLevels);
  md.core.ruler.push("appendices", appendices);
  md.core.ruler.push("collect_ids", collectIds);

  // A link without text whose target is an id of a known kind, `[](#eq-gauss)`, is a cross-reference like
  // `@eq-gauss`: it gets the generated text. A link with text is the author's own and stays a link.
  const LINK_XREF = new RegExp(`^#((?:${XREF_KINDS.join("|")})[-:][\\w:.-]*[\\w])$`);
  md.core.ruler.push("link_xrefs", (state) => {
    for (const block of state.tokens) {
      const children = block.type === "inline" ? block.children : null;
      for (let i = 0; children && i < children.length - 1; i++) {
        if (children[i].type !== "link_open" || children[i + 1].type !== "link_close") continue;
        const m = (children[i].attrGet("href") ?? "").match(LINK_XREF);
        if (!m) continue;
        const token = new state.Token("xref", "a", 0);
        token.meta = { id: m[1] };
        children.splice(i, 2, token);
      }
    }
  });

  // With `env.sourceLines`, every block says which lines of the source it came from (`data-src-line`, and
  // `data-src-end`, which is the line after its last one; both from 0). The preview asks the layout where such elements were
  // put, to scroll along with the editor. A `data-` attribute does not make a PDF destination as an `id`
  // would, and nothing in the PDF carries it.
  md.core.ruler.push("source_lines", (state) => {
    if (!state.env.sourceLines) return;
    for (const token of state.tokens) {
      if (!token.map || token.hidden || token.type === "inline" || token.nesting === -1) continue;
      token.attrSet("data-src-line", String(token.map[0]));
      token.attrSet("data-src-end", String(token.map[1]));
    }
  });
  // the blocks that are not drawn by `renderToken`: the attributes are put into their first tag
  for (const name of ["fence", "code_block", "math_block"]) {
    const rule = md.renderer.rules[name];
    md.renderer.rules[name] = (tokens, index, ...rest) => {
      const html = rule(tokens, index, ...rest);
      const { map } = tokens[index];
      return map && rest[1]?.sourceLines ? html.replace(/^(\s*<[A-Za-z][\w-]*)/, `$1 data-src-line="${map[0]}" data-src-end="${map[1]}"`) : html;
    };
  }

  md.renderer.rules.xref = (tokens, index, options, env) => {
    const id = tokens[index].meta.id;
    const tag = env.ids?.get(id);
    const kind = id.match(/^[a-z]+/)[0];
    const classes = ["xref", `xref-${kind}`];
    if (!tag) classes.push("xref-missing");
    else if (/^h[1-6]\b/.test(tag)) classes.push(`xref-level-${tag[1]}`, ...(tag.includes(".unnumbered") ? ["xref-unnumbered"] : []));
    if (tag?.endsWith(".appendix")) classes.push("xref-appendix");
    return `<a class="${classes.join(" ")}" href="#${escapeHtml(id)}"><span class="xref-id">${escapeHtml(id)}</span></a>`;
  };

  md.renderer.rules.citation = (tokens, index, options, env) => {
    const { html, raw, noteIndex } = tokens[index].meta;
    if (html == null) return escapeHtml(raw);
    if (env.citations.noteStyle && !env.inFootnote) {
      return `<span class="footnote" id="csl-note-${noteIndex}" role="doc-footnote" data-footnote-number="${noteIndex}">${html}</span>`;
    }
    return `<span class="citation">${html}</span>`;
  };

  // Keep the plugin's Markdown parsing and move its collected bodies to their first call.
  // Span-based blocks keep the surrounding paragraph valid HTML when a note contains paragraphs or lists.
  md.core.ruler.push("native_footnotes", (state) => {
    const start = state.tokens.findIndex((token) => token.type === "footnote_block_open");
    if (start < 0) return;
    const tail = state.tokens.splice(start);
    const notes = new Map();
    for (let i = 1; i < tail.length - 1; i++) {
      if (tail[i].type !== "footnote_open") continue;
      const id = tail[i].meta.id;
      const body = [];
      while (++i < tail.length && tail[i].type !== "footnote_close") {
        if (tail[i].type !== "footnote_anchor") body.push(tail[i]);
      }
      if (body.length === 3 && body[0].type === "paragraph_open" && body[1].type === "inline") {
        notes.set(id, [body[1]]);
        continue;
      }
      for (const token of body) {
        if (token.type === "hr") {
          token.type = "html_block";
          token.content = '<span class="footnote-block footnote-hr"></span>';
        } else if (token.block && token.tag && token.nesting) {
          if (token.nesting === 1) token.attrJoin("class", `footnote-block footnote-${token.tag}`);
          token.tag = "span";
        }
      }
      notes.set(id, body);
    }
    state.env.nativeFootnotes = notes;
  });

  md.renderer.rules.footnote_ref = (tokens, index, options, env, self) => {
    const { id, subId = 0 } = tokens[index].meta;
    const anchor = id + 1;
    const number = env.noteNumbers?.get(id) ?? anchor;
    const note = env.nativeFootnotes?.get(id);
    if (!note) {
      return `<sup class="footnote-ref"><a href="#fn${anchor}" id="fnref${anchor}:${subId}">${number}</a></sup>`;
    }
    env.nativeFootnotes.delete(id);
    const body = self.render(note, options, { ...env, inFootnote: true }).trim();
    return `<span class="footnote" id="fn${anchor}" role="doc-footnote" data-footnote-number="${number}">${body}</span>`;
  };

  function formatCitations(tokens, env) {
    const clusters = [];
    const notes = new Map();
    let number = 0;
    const visit = (tokens, noteIndex = 0) => {
      for (const token of tokens) {
        if (token.type === "citation") {
          const cluster = token.meta;
          cluster.noteIndex = env.citations.noteStyle
            ? noteIndex || (cluster.items.every(({ id }) => env.citations.has(id)) ? ++number : 0)
            : 0;
          clusters.push(cluster);
        } else if (token.type === "footnote_ref" && !notes.has(token.meta.id)) {
          const id = token.meta.id;
          notes.set(id, ++number);
          visit(env.nativeFootnotes?.get(id) ?? [], number);
        } else if (token.children && token.type !== "image") {
          visit(token.children, noteIndex);
        }
      }
    };
    visit(tokens);
    try {
      const { bibliography, errors } = env.citations.format(clusters);
      if (env.citations.noteStyle) env.noteNumbers = notes;
      return { bibliography, errors };
    } catch (error) {
      for (const cluster of clusters) delete cluster.html;
      return { bibliography: "", errors: [`citations: ${error.message}`] };
    }
  }

  // ---------- front matter ----------

  // A YAML block between --- lines at the start (empty lines may come before it). Its lines are blanked rather than removed, so
  // that the line numbers of the rest (for the outline) stay right.
  const FRONT_MATTER = /^(?:[ \t]*\r?\n)*---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
  function splitFrontMatter(source) {
    const m = String(source).match(FRONT_MATTER);
    if (!m) return { meta: {}, body: String(source), errors: [] };
    const firstLine = m[0].slice(0, m[0].indexOf("---")).split("\n").length + 1;
    let meta;
    try {
      meta = yaml.load(m[1], { schema: yaml.CORE_SCHEMA }); // YAML 1.2 core: a date stays the text that was written
    } catch (err) {
      return { meta: {}, body: blank(source, m[0]), errors: [yamlProblem(err, m[1], firstLine)] };
    }
    if (meta == null) meta = {};
    if (typeof meta !== "object" || Array.isArray(meta)) return { meta: {}, body: String(source), errors: [] }; // not front matter
    return { meta, body: blank(source, m[0]), errors: [] };
  }
  // The parser's message, with what to do about the most common mistake: a value with ": " in it
  function yamlProblem(err, text, firstLine) {
    const line = err.mark?.line;
    const [, key, value] = text.split("\n")[line]?.match(/^\s*(?:- +)?([\w-]+):[ \t]+([^\s"'[{|>].*:(?:[ \t].*)?)$/) ?? [];
    const advice = key ? `: a value with a colon needs quotes, ${key}: ${JSON.stringify(value.trim())}` : "";
    return `front matter: ${err.reason || err.message}${line === undefined ? "" : ` (line ${line + firstLine})`}${advice}`;
  }
  const blank = (source, block) => "\n".repeat(block.split("\n").length - 1) + String(source).slice(block.length);

  const scalar = (value) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : null;
  // The boundary of the Markdown stage: { body_html, model, errors }.
  //   body_html  the converted text (what goes inside <main>), without the title block
  //   model      plain data about the document, serializable as JSON:
  //                meta  the front matter as parsed (title, author, abstract, ...), unrendered
  //                ids   the target index: every id of the text with the tag of its element,
  //                      for cross-references and, later, tables of contents
  //                headings  the sections, for the table of contents (see contents)
  //                macros  the TeX macros that the text defines, if any, for the formulas of the title block
  //   errors     problems to show in the log (front matter that is not valid YAML, unknown citation keys,
  //              cross-references to nothing, formulas with errors)
  // `options.frontMatter` is a splitFrontMatter() result made earlier (the page needs the front matter to
  // prepare the citations, see citations.js), and `options.citations` the prepared citations.
  // The bibliography is in the block `::: {#refs}`, or else the last element of body_html.
  // Everything after it (the template and its style sheet) takes only these three.
  // `options.sourceLines` marks the blocks with the lines they came from (see `source_lines`).
  function renderBody(source, options = {}) {
    const { meta, body, errors } = options.frontMatter ?? splitFrontMatter(source);
    const env = { sourceLines: Boolean(options.sourceLines), resolveImage: options.resolveImage, citations: options.citations, isText: true, hasTitle: Boolean(scalar(meta.title)) };
    const tokens = md.parse(body, env);
    // An abstract with citations is part of the text for their order (it comes first) and is rendered here, with
    // the ids of the text known; templateVariables takes the HTML from the model. Without citations it is
    // rendered there like any other field.
    let abstractTokens;
    let abstractEnv;
    if (env.citations && typeof meta.abstract === "string") {
      abstractEnv = { citations: env.citations, knownIds: env.ids, resolveImage: options.resolveImage };
      abstractTokens = parseValue(meta.abstract, abstractEnv);
      if (!hasCitation(abstractTokens)) abstractTokens = undefined;
    }
    const missing = missingTargets(tokens, env, scalar(meta.abstract)).map((id) => `cross-reference: no element has the id ${id}`);
    const references = env.citations && formatCitations(abstractTokens ? [...abstractTokens, ...tokens] : tokens, env);
    env.macros = macroSet();
    env.mathErrors = new Set();
    const placed = placeBibliography(tokens, references?.bibliography);
    const main = md.renderer.render(tokens, md.options, env);
    // the bibliography is part of the text: the last thing in <main>, if the text has no place for it
    const heading = scalar(meta["reference-section-title"]) ?? env.citations?.heading ?? "References";
    const bibliographyId = freeId("bibliography", env.ids);
    const bibliography = references?.bibliography && !placed
      ? `<section class="bibliography" role="doc-bibliography">\n<h2 id="${bibliographyId}">${escapeHtml(heading)}</h2>\n${references.bibliography}</section>\n`
      : "";
    const model = { meta: plainData(meta), ids: Object.fromEntries(env.ids ?? []) };
    model.headings = contents(tokens, env);
    if (bibliography) model.headings.push({ level: 2, id: bibliographyId, html: escapeHtml(heading), unnumbered: true, appendix: false });
    // The title block comes before the text, but its formulas can use the macros of the text as well.
    if (env.macros.sources.length) model.macros = env.macros.sources;
    const fieldMath = () => ({ macros: macroSet(model.macros), mathErrors: env.mathErrors, mathPlace: "front matter" });
    if (abstractTokens) model.rendered = { abstract: md.renderer.render(abstractTokens, md.options, Object.assign(abstractEnv, fieldMath())) };
    if (JSON.stringify(model.meta).includes("$")) templateVariables({ body_html: "", model }, fieldMath()); // for its errors
    return { body_html: main + bibliography, model, errors: [...errors, ...missing, ...(references?.errors ?? []), ...env.mathErrors] };
  }

  // Puts the bibliography at the end of the first block `::: {#refs}`, without a heading, as Pandoc does. Returns whether
  // there is such a block.
  function placeBibliography(tokens, bibliography) {
    const start = tokens.findIndex(isRefs);
    if (start < 0) return false;
    if (!bibliography) return true;
    const end = tokens.findIndex((token, i) => i > start && token.type === "container_div_close" && token.level === tokens[start].level);
    tokens[start].attrJoin("class", "bibliography");
    tokens[start].attrSet("role", "doc-bibliography");
    const token = Object.assign(Object.create(Object.getPrototypeOf(tokens[start])), tokens[start], { type: "html_block", tag: "", nesting: 0, attrs: null, map: null, content: bibliography });
    tokens.splice(end, 0, token);
    return true;
  }

  // The sections of the text for the table of contents: [{ level, id, html, unnumbered, appendix }]. Notes are left out of
  // the titles, and so are ids, which would be there twice.
  function contents(tokens, env) {
    const result = [];
    tokens.forEach((token, i) => {
      if (token.type !== "heading_open" || !/^h[2-4]$/.test(token.tag)) return;
      const title = tokens[i + 1].children.filter(({ type }) => type !== "footnote_ref").map((child) => {
        if (!child.attrGet("id")) return child;
        return Object.assign(Object.create(Object.getPrototypeOf(child)), child, { attrs: child.attrs.filter(([name]) => name !== "id") });
      });
      result.push({
        level: Number(token.tag[1]),
        id: token.attrGet("id"),
        html: md.renderer.renderInline(title, md.options, env),
        unnumbered: tagOf(token).endsWith(".unnumbered"),
        appendix: env.ids.get(token.attrGet("id"))?.endsWith(".appendix") ?? false,
      });
    });
    return result;
  }

  // The table of contents as nested lists. The style sheet writes the numbers and the pages, with
  // target-counter(attr(data-target), ...). A title that has a link of its own (a reference) is not a link.
  function tocHtml(headings) {
    let html = "";
    const open = []; // the levels of the lists that are open
    for (const { level, id, html: title, unnumbered, appendix } of headings) {
      while (open.length > 1 && level < open.at(-1)) {
        html += "</li>\n</ul>\n";
        open.pop();
      }
      if (!open.length || level > open.at(-1)) {
        html += `${open.length ? "\n" : ""}<ul>\n`;
        open.push(level);
      } else html += "</li>\n";
      const target = `#${escapeHtml(id)}`;
      html += `<li class="toc-${level}${unnumbered ? " unnumbered" : ""}${appendix ? " appendix" : ""}"><div class="toc-entry" data-target="${target}">${
        /<a\b/.test(title) ? `<span>${title}</span>` : `<a href="${target}">${title}</a>`}</div>`;
    }
    return html + "</li>\n</ul>\n".repeat(open.length);
  }

  const hasCitation = (tokens) => tokens.some((token) => token.type === "citation" || (token.children && hasCitation(token.children)));

  // The model must survive JSON unchanged, so a date that YAML parsed (`date: 2026-12-05`) becomes the
  // string a template would show for it (JSON would turn the Date into a full timestamp).
  function plainData(value) {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (Array.isArray(value)) return value.map(plainData);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plainData(v)]));
    return value;
  }

  // Markdown in a field: a text of several lines (written with `|`) is block Markdown, and one line is inline.
  const parseValue = (text, env) => (text.includes("\n") ? md.parse(text, env) : md.parseInline(text.trim(), env));

  // The variables of template.html (template.js) for a { body_html, model }: every field of the front matter under
  // its own name, `body`, and `toc`, the table of contents. Texts become HTML (see parseValue), lists and maps keep their shape with every item
  // treated the same way, and booleans stay booleans (`$if(draft)$`). The one exception is `author`, which is a list
  // of maps for a bare name as well. The variables are made from the model alone, so a field can refer to the text
  // (e.g. "see @tbl-results").
  function templateVariables({ body_html, model }, options = {}) {
    const env = { knownIds: new Map(Object.entries(model.ids ?? {})), macros: macroSet(model.macros), ...options };
    const prepare = (value) => {
      if (Array.isArray(value)) return value.map(prepare).filter((v) => v !== undefined);
      if (typeof value === "boolean") return value;
      if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, prepare(v)]).filter(([, v]) => v !== undefined));
      }
      if (scalar(value) == null) return undefined;
      const own = { ...env };
      return md.renderer.render(parseValue(scalar(value), own), md.options, own);
    };
    const { author, abstract, ...rest } = model.meta ?? {};
    const variables = prepare(rest);
    if (abstract != null) variables.abstract = model.rendered?.abstract ?? prepare(abstract);
    if (author != null) {
      variables.author = (Array.isArray(author) ? author : [author])
        .map((a) => (scalar(a) != null ? { name: prepare(a) } : prepare(a)))
        .filter((a) => a && !Array.isArray(a) && Object.keys(a).length);
    }
    variables.body = body_html;
    if (model.headings?.length) variables.toc = tocHtml(model.headings);
    else delete variables.toc;
    return variables;
  }

  // The text alone, without a template: { html, meta, errors }
  function renderDocument(source, options = {}) {
    const { body_html, model, errors } = renderBody(source, options);
    return { html: `<main>\n${body_html}</main>\n`, meta: model.meta, errors };
  }

  function imageDestination(source, state, start) {
    const labelEnd = md.helpers.parseLinkLabel(state, start + 1, false);
    if (labelEnd < 0) return;
    const suffix = labelEnd + 1;
    const skipSpace = (offset) => {
      while (offset < source.length && /[ \t\r\n]/.test(source[offset])) offset++;
      return offset;
    };
    if (source[suffix] === "(") {
      const from = skipSpace(suffix + 1);
      const destination = md.helpers.parseLinkDestination(source, from, source.length);
      if (!destination.ok) return;
      const after = skipSpace(destination.pos);
      const title = after > destination.pos && md.helpers.parseLinkTitle(source, after, source.length);
      const end = title?.ok ? skipSpace(title.pos) : after;
      if (source[end] !== ")") return;
      const brackets = source[from] === "<";
      return { from, to: destination.pos, end: end + 1, href: md.normalizeLink(destination.str),
        replace: (path) => brackets ? `<${path}>` : path };
    }

    let to = suffix;
    let label = source.slice(start + 2, labelEnd);
    if (source[suffix] === "[") {
      const referenceEnd = md.helpers.parseLinkLabel(state, suffix);
      if (referenceEnd >= 0) {
        to = referenceEnd + 1;
        label = source.slice(suffix + 1, referenceEnd) || label;
      }
    }
    const reference = state.env.references?.[md.utils.normalizeReference(label)];
    if (!reference) return;
    const title = reference.title
      ? ` "${reference.title.replace(/&/g, "&amp;").replace(/["\\]/g, "\\$&")}"`
      : "";
    // Rewrite the image use, since other images and ordinary links can share its definition.
    return { from: suffix, to, end: to, href: reference.href, replace: (path) => `(${path}${title})` };
  }

  function rewriteImages(source, references, hrefs) {
    let result = "";
    let cursor = 0;
    for (const reference of references) {
      const href = hrefs.get(reference.href);
      if (!href) continue;
      result += source.slice(cursor, reference.from) + reference.replace(href);
      cursor = reference.to;
    }
    return result + source.slice(cursor);
  }

  function webImages(source) {
    if (!source.includes("![")) return [];
    const env = {};
    md.parse(splitFrontMatter(source).body, env);
    // Blockquotes strip their markers before inline parsing. Blank the markers without
    // moving offsets so a multiline image destination can still map to the original source.
    const inlineSource = source.replace(/^([ \t]*(?:>[ \t]*)+)/gm, (prefix) => " ".repeat(prefix.length));
    const state = new md.inline.State(inlineSource, md, env, []);
    let probePrefix = "https://helium-image-probe.invalid/";
    while (source.includes(probePrefix)) probePrefix += "_/";
    const candidates = [];
    const probes = new Map();
    for (let start = source.indexOf("!["); start !== -1;) {
      const candidate = imageDestination(inlineSource, state, start);
      if (candidate && /^(?:https?:)?\/\//i.test(candidate.href)) {
        const probe = probePrefix + candidates.length;
        probes.set(probe, candidate);
        candidates.push({ ...candidate, href: probe });
        start = source.indexOf("![", candidate.end);
      } else {
        start = source.indexOf("![", start + 2);
      }
    }
    if (!candidates.length) return [];

    // Parse once more with marked destinations. Only real image tokens survive this check,
    // so the same syntax in code fences, inline code, HTML, and escaped text is ignored.
    const marked = rewriteImages(source, candidates, new Map(candidates.map(({ href }) => [href, href])));
    const markedEnv = {};
    const tokens = md.parse(splitFrontMatter(marked).body, markedEnv);
    const actual = new Set();
    function collect(items) {
      for (const token of items) {
        if (token.type === "image") actual.add(token.attrGet("src"));
        else if (token.children) collect(token.children);
      }
    }
    collect(tokens);
    for (const note of markedEnv.nativeFootnotes?.values() ?? []) collect(note);
    return candidates.filter(({ href }) => actual.has(href)).map(({ href }) => probes.get(href));
  }

  // The text of inline Markdown without its markup, for <title> and the like: "On $\int e^{-x}$ and *more*" is
  // "On \int e^{-x} and more" (math stays its TeX source).
  function plainText(text) {
    return md.parseInline(String(text ?? ""), {}).map((block) => textOf(block.children ?? [])).join("").replace(/\s+/g, " ").trim();
  }

  // Headings (level and text), used for the outline. Code blocks are skipped.
  function headings(source) {
    const result = [];
    const tokens = md.parse(splitFrontMatter(source).body, {});
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== "heading_open") continue;
      const text = tokens[i + 1].children
        .filter((child) => child.type === "text" || child.type === "code_inline" || child.type === "math_inline")
        .map((child) => child.content)
        .join("");
      result.push({ level: Number(tokens[i].tag.slice(1)), text, line: tokens[i].map ? tokens[i].map[0] : 0 });
    }
    return result;
  }

  return { FRONT_MATTER, render: (source) => md.render(source), renderBody, templateVariables, renderDocument, splitFrontMatter, plainText, headings, renderMath, webImages, rewriteImages };
});
