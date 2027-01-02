(async () => {
  "use strict";

  const loadingLibrary = HeliumLibrary.fetched();

  // Auto-compile starts this long after the last keystroke. It can be short because compiles never pile
  // up: one requested while another is running waits for it, and further requests merge into that one
  // (see compile), so a slow document is recompiled back to back while typing, never once per character.
  const AUTO_COMPILE_DELAY_MS = 30;
  const GITHUB_CLIENT_ID = "";
  const EDITOR_FONTS = {
    geist: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    recursive: '"Recursive", ui-monospace, SFMono-Regular, Menlo, monospace',
    lisnoti: '"Lisnoti Code", ui-monospace, SFMono-Regular, Menlo, monospace',
  };
  // a font from a server of its own is loaded when it is chosen, so that the page never waits for that server
  const EDITOR_FONT_SHEETS = { lisnoti: "https://lisnoti.com/lisnoti-code.css" };
  const $ = (id) => document.getElementById(id);
  let githubStorage;

  // ---------- persisted state ----------

  const tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const store = HeliumStorage.create(() => localStorage, tabId);
  const stored = store.load();
  // the styles of the Studio and the example documents (styles/*.css, examples/)
  const library = await loadingLibrary.catch((error) => {
    $("status").textContent = `The Studio could not start. ${error.message}`;
    throw error;
  });
  const saved = { ...stored.prefs, ...HeliumWorkspace.adopt(stored.doc, library.files) };
  // a first visit opens the example of the article, with its files
  const firstVisit = typeof saved.source !== "string" && !saved.assetEntries?.length;
  if (firstVisit) Object.assign(saved, { source: library.examples.article.source, customCss: library.examples.article.customCss });
  const state = {
    name: saved.name || "Untitled Document",
    source: typeof saved.source === "string" ? saved.source : library.examples.default.source,
    // the style sheet of the document: its first line imports the style, the options are custom properties in it
    customCss: HeliumImports.complete(saved.customCss ?? ""),
    markdownPreprocessing: saved.markdownPreprocessing ?? true,
    completeHtml: saved.completeHtml ?? (saved.markdownPreprocessing === false),
    layout: saved.layout || "split",
    editorFont: Object.hasOwn(EDITOR_FONTS, stored.prefs.editorFont) ? stored.prefs.editorFont : "geist",
    editorWidth: saved.editorWidth || null,
    showSidebar: saved.showSidebar ?? true,
    sideTab: ["document", "files"].includes(saved.sideTab) ? saved.sideTab : "style",
    zoom: saved.zoom || "fit-width",
    scrollSync: saved.scrollSync ?? true, // the preview follows the editor
    ...(saved.githubProject && { githubProject: saved.githubProject }),
    ...(Array.isArray(saved.assetEntries) && { assetEntries: saved.assetEntries }),
  };
  store.adopt(state);
  const assetStorage = HeliumAssets.create(window.indexedDB);
  let workspaceAssets = new Map();
  let assetReady;

  let saveTimer;
  let saveProblem = null; // "conflict" | "unavailable"
  let leaving = false; // the user chose to reload and drop this tab's copy
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  }
  function save() {
    clearTimeout(saveTimer);
    store.savePrefs(state);
    const result = store.saveDoc(state);
    if (result.ok) showSaveProblem(store.isBehind() ? "conflict" : null);
    else {
      showSaveProblem(result.reason);
      if (result.reason === "unavailable") saveTimer = setTimeout(save, 5000);
    }
  }
  function showSaveProblem(problem) {
    saveProblem = problem;
    $("save-notice").hidden = !problem;
    if (!problem) return;
    const conflict = problem === "conflict";
    $("save-message").textContent = conflict
      ? "Another tab saved a newer version. This tab is not saving."
      : "Not saved: the browser's storage cannot be written.";
    $("save-reload").hidden = $("save-overwrite").hidden = !conflict;
  }
  function saveEditor() {
    if (githubStorage) {
      save();
      if (!saveProblem) githubStorage.save();
    }
    compile();
  }
  function download(name, content, type = "text/plain") {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const fileStem = () => (state.name || "document").replace(/[^\w.-]+/g, "_");
  // Project: everything, as the folder that Import and the command line read. HTML and CSS: what umbruch gets,
  // with the images as files.
  async function exportAs(kind) {
    try {
      if (kind === "markdown") return download(`${fileStem()}.md`, state.source);
      await assetReady;
      if (kind === "project") {
        const files = await assetStorage.get(state.assetEntries ?? []);
        const assets = files.map(({ path, contents }) => ({ path, data: HeliumAssets.decode(contents) }));
        return download(`${fileStem()}.zip`, HeliumZip.create(HeliumWorkspace.projectFiles(state, assets, styleSheets().files)), "application/zip");
      }
      const { html, css } = await buildOutput({ stylesheetHref: "style.css", linkFiles: true });
      const files = [{ name: "index.html", data: html }];
      if (css) files.push({ name: "style.css", data: (await HeliumFonts.embedStylesheet(css)).css });
      for (const [path, { contents }] of workspaceAssets) {
        const used = [path, HeliumAssets.href(path)].some((name) => html.includes(name) || css.includes(name));
        if (used) files.push({ name: path, data: HeliumAssets.decode(contents) });
      }
      download(`${fileStem()}-html.zip`, HeliumZip.create(files), "application/zip");
    } catch (error) {
      alert(`Export failed. ${error.message}`);
    }
  }
  $("save-download").onclick = () => exportAs("project");
  $("save-reload").onclick = () => {
    leaving = true;
    location.reload();
  };
  $("save-overwrite").onclick = () => {
    if (!confirm("Replace the newer version from the other tab with this tab's copy?")) return;
    const result = store.saveDoc(state, { force: true });
    showSaveProblem(result.ok ? null : result.reason);
  };
  // another tab wrote the document (this event never fires in the tab that wrote)
  window.addEventListener("storage", (event) => {
    if (event.key === HeliumStorage.DOC_KEY && store.isBehind()) showSaveProblem("conflict");
  });
  // what is still waiting for the timer; the revision check applies here too
  window.addEventListener("pagehide", () => {
    if (!leaving) save();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !leaving) save();
  });
  window.addEventListener("beforeunload", (event) => {
    if (leaving || !store.isDirty(state)) return;
    save();
    if (saveProblem) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  let latency = null; // `?latency`, see latency.js

  // ---------- editor ----------

  // The editor shows the source, optional custom CSS, or the generated HTML document (read-only).
  // A narrow screen (a phone) shows one pane at a time and keeps the sidebar in a drawer.
  const narrow = window.matchMedia("(max-width: 760px)");
  // A touch screen gets a plain textarea (see plain-editor.js): CodeMirror's own selection and rendering
  // do not work well with the touch handles, "Select all" and the keyboard.
  const plainEditor = window.matchMedia("(pointer: coarse)").matches;
  const editor = plainEditor
    ? HeliumPlainEditor.create($("editor-host"), { value: state.source, mode: "helium-markdown", onSave: saveEditor, onShow: () => showInPreview() })
    : CodeMirror($("editor-host"), {
    value: state.source,
    mode: "helium-markdown",
    lineNumbers: !narrow.matches,
    lineWrapping: true,
    styleActiveLine: true,
    indentUnit: 2,
    tabSize: 2,
    extraKeys: {
      "Ctrl-S": saveEditor,
      "Cmd-S": saveEditor,
      "Ctrl-Enter": () => compile(),
      "Cmd-Enter": () => compile(),
      "Shift-Ctrl-Enter": () => showInPreview(),
      "Shift-Cmd-Enter": () => showInPreview(),
      Tab: (cm) => cm.execCommand(cm.somethingSelected() ? "indentMore" : "insertSoftTab"),
    },
  });
  const editorFontSelect = $("editor-font");
  editorFontSelect.value = state.editorFont;
  function applyEditorFont() {
    const font = EDITOR_FONTS[state.editorFont];
    const sheet = EDITOR_FONT_SHEETS[state.editorFont];
    if (sheet && !document.querySelector(`link[href="${sheet}"]`)) {
      document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: sheet, onload: applyEditorFont }));
    }
    document.documentElement.style.setProperty("--editor-mono", font);
    editor.refresh();
    // CodeMirror and the touch editor cache measurements; update them after the web font loads too.
    if (document.fonts) document.fonts.load(`400 16px ${font}`).then(() => editor.refresh()).catch(() => {});
  }
  editorFontSelect.onchange = () => {
    state.editorFont = editorFontSelect.value;
    applyEditorFont();
    persist();
  };
  applyEditorFont();
  const markdownDoc = editor.getDoc();
  const customCssDoc = plainEditor ? HeliumPlainEditor.Doc(state.customCss, "css") : CodeMirror.Doc(state.customCss, "css");
  const htmlDoc = plainEditor ? HeliumPlainEditor.Doc("", "htmlmixed") : CodeMirror.Doc("", "htmlmixed");
  let sourceView = "markdown";

  // The shared HTML for export and layout, with diagnostics for the compile log (public/pipeline.js, which the
  // command line uses too). It takes a snapshot, so that an edit during the await cannot change it.
  function buildOutput(options = { sourceLines: true }) {
    return HeliumPipeline.build(
      { source: markdownDoc.getValue(), name: state.name, markdownPreprocessing: state.markdownPreprocessing, completeHtml: state.completeHtml, customCss: state.customCss, files: new Map(workspaceAssets) },
      { ...options, styles: library.files },
    );
  }

  // the files the document refers to that the workspace does not have (an image, the bibliography, a citation style)
  function showMissingFiles(references) {
    const missing = references.filter(({ found }) => !found);
    const list = $("workspace-missing");
    list.replaceChildren(...missing.map(({ path, kind }) => {
      const item = document.createElement("li");
      item.textContent = `${path} (${kind})`;
      return item;
    }));
    $("workspace-missing-box").hidden = missing.length === 0;
  }

  let htmlRevision = 0;
  async function refreshHtmlView() {
    if (sourceView !== "html") return;
    const revision = ++htmlRevision;
    const { html } = await buildOutput({ stylesheetHref: "style.css", linkFiles: true });
    if (sourceView !== "html" || revision !== htmlRevision) return;
    const scroll = editor.getScrollInfo();
    htmlDoc.setValue(html);
    editor.scrollTo(scroll.left, scroll.top);
  }

  // called whenever the Markdown or the style settings changed
  let autoTimer;
  function contentChanged() {
    persist();
    refreshHtmlView();
    $("pdf-viewer").classList.add("stale");
    clearTimeout(autoTimer);
    autoTimer = setTimeout(compile, AUTO_COMPILE_DELAY_MS);
  }

  markdownDoc.on("change", () => {
    state.source = markdownDoc.getValue();
    updateOutline();
    showFrontMatter();
    contentChanged();
  });

  // The custom CSS with the files that it imports (see `resolve` in css-imports.js)
  let sheets = {};
  function styleSheets() {
    if (sheets.customCss !== state.customCss || sheets.assets !== workspaceAssets) {
      sheets = { customCss: state.customCss, assets: workspaceAssets, ...HeliumPipeline.sheets(state.customCss, workspaceAssets, library.files) };
    }
    return sheets;
  }

  customCssDoc.on("change", () => {
    state.customCss = customCssDoc.getValue();
    showStyle();
    contentChanged();
  });
  // what depends on the style sheets: after a change to the custom CSS or to the files
  function showStyle() {
    buildStylePanel();
    showStyleValues();
    showFrontMatter();
  }

  // the syntax is that of the Markdown
  function updateSyntaxButton() {
    const possible = sourceView === "markdown" && state.markdownPreprocessing;
    $("syntax-btn").hidden = !possible;
    if (!possible) showSyntax(false);
  }

  // Markdown, or HTML that gets the style or is sent as it is
  const inputFormat = $("input-format");
  function updateInputControls() {
    const direct = !state.markdownPreprocessing && state.completeHtml;
    inputFormat.value = state.markdownPreprocessing ? "markdown" : direct ? "complete" : "fragment";
    if (sourceView === "markdown") editor.setOption("mode", state.markdownPreprocessing ? "helium-markdown" : "htmlmixed");
    $("style-choice").hidden = direct;
    updateSyntaxButton();
    $("outline-section").hidden = !state.markdownPreprocessing;
    document.querySelector('[data-source="custom-css"]').disabled = direct;
    if (direct && sourceView === "custom-css") setSourceView("markdown");
    $("front-matter").hidden = !state.markdownPreprocessing;
    $("input-description").hidden = !direct;
  }
  updateInputControls();
  inputFormat.onchange = () => {
    state.markdownPreprocessing = inputFormat.value === "markdown";
    state.completeHtml = inputFormat.value === "complete";
    updateInputControls();
    updateOutline();
    showFrontMatter();
    contentChanged();
  };

  // the editor's own settings close like a menu
  const editorSettings = $("editor-settings");
  document.addEventListener("pointerdown", (event) => {
    if (!editorSettings.contains(event.target)) editorSettings.open = false;
  });
  editorSettings.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    editorSettings.open = false;
    editorSettings.querySelector("summary").focus();
  });

  function setSourceView(view) {
    sourceView = view;
    for (const b of document.querySelectorAll("[data-source]")) b.classList.toggle("active", b.dataset.source === view);
    const isHtml = view === "html";
    $("show-in-preview").hidden = view !== "markdown";
    $("css-help").hidden = view !== "custom-css";
    updateSyntaxButton();
    $("source-tab").textContent = { markdown: "main.md", "custom-css": "custom.css", html: "document.html" }[view];
    $("source-hint").textContent = isHtml
      ? "Read-only"
      : view === "custom-css"
          ? "The style and your own rules"
        : GITHUB_CLIENT_ID && state.githubProject ? "Ctrl/⌘ + S to save" : "";
    editor.setOption("readOnly", isHtml);
    editor.swapDoc({ markdown: markdownDoc, "custom-css": customCssDoc, html: htmlDoc }[view]);
    if (view === "markdown") editor.setOption("mode", state.markdownPreprocessing ? "helium-markdown" : "htmlmixed");
    if (isHtml) refreshHtmlView();
    editor.refresh();
  }
  for (const b of document.querySelectorAll("[data-source]")) b.onclick = () => setSourceView(b.dataset.source);

  document.addEventListener("keydown", (e) => {
    if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "s" || e.key === "Enter")) {
      e.preventDefault();
      if (e.key === "Enter") compile();
      else if (!e.repeat) saveEditor();
    }
  });

  // ---------- sidebar ----------

  // shows a place of the text in the editor
  function goTo(line, ch = 0) {
    if (sourceView !== "markdown") setSourceView("markdown");
    if (narrow.matches) {
      workspace.classList.remove("drawer-open"); // the drawer would cover the place
      if (workspace.dataset.layout === "pdf") setLayout("editor");
    } else editor.focus(); // (on a phone that would bring up the keyboard)
    editor.setCursor({ line, ch });
    editor.scrollIntoView({ line, ch }, 80);
  }

  function updateOutline() {
    const list = $("outline");
    list.textContent = "";
    for (const heading of state.markdownPreprocessing ? HeliumMarkdown.headings(markdownDoc.getValue()) : []) {
      if (heading.level > 3 || !heading.text) continue;
      const li = document.createElement("li");
      li.className = `level-${heading.level}`;
      li.textContent = heading.text;
      li.title = heading.text;
      li.onclick = () => goTo(heading.line);
      list.appendChild(li);
    }
    if (!list.children.length) list.innerHTML = '<li class="empty">No headings</li>';
  }

  // The fields of the front matter that the style shows and the Studio knows, whether the document has them, and those it
  // has that nothing uses (see front-matter.js). The text stays the only place where they are edited.
  let frontMatterKey = null;
  function showFrontMatter() {
    if (!state.markdownPreprocessing) return;
    const source = markdownDoc.getValue();
    const { fields, general, unused, errors } = HeliumFrontMatter.check(source, shownFields());
    const key = JSON.stringify([fields, general, unused, errors]);
    if (key === frontMatterKey) return;
    frontMatterKey = key;

    const element = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? "" });
    const list = (title, rows) => {
      if (!rows.length) return [];
      const ul = element("ul", "field-list");
      ul.setAttribute("aria-label", title);
      ul.append(...rows);
      return [ul];
    };
    const row = ({ name, set }) => {
      const li = document.createElement("li");
      const button = Object.assign(element("button", set ? "is-set" : ""), { type: "button" });
      button.title = set ? `Go to ${name}` : `Add ${name} to the text`;
      button.append(element("code", "", name), element("small", "", set ? "" : "Add"));
      button.onclick = () => openField(name);
      li.append(button);
      return li;
    };
    const strange = ({ name, meant }) => {
      const li = document.createElement("li");
      const button = Object.assign(element("button", "is-unused"), { type: "button", title: `Go to ${name}` });
      button.append(element("code", "", name), element("small", "", `not shown by this style${meant ? `: ${meant}?` : ""}`));
      button.onclick = () => openField(name.split(".")[0]);
      li.append(button);
      return li;
    };
    const more = element("details", "field-more");
    more.open = general.some(({ set }) => set) || Boolean($("front-matter-fields").querySelector(".field-more")?.open);
    more.append(element("summary", "", "Language and references"), ...list("Language and references", general.map(row)));
    $("front-matter-fields").replaceChildren(
      ...errors.map((message) => element("p", "style-error", message)),
      ...list("Fields that nothing uses", unused.map(strange)),
      ...list("Fields that the style shows", fields.map(row)),
      more,
    );
  }

  function openField(name) {
    const source = markdownDoc.getValue();
    const place = HeliumFrontMatter.locate(source).find((field) => field.name === name);
    if (place) return goTo(place.line);
    const { fields, general } = HeliumFrontMatter.check(source, shownFields());
    const bib = [...workspaceAssets.keys()].find((path) => /\.(bib|json)$/i.test(path));
    const csl = [...workspaceAssets.keys()].find((path) => /\.csl$/i.test(path));
    const file = { bibliography: bib, csl }[name];
    const added = HeliumFrontMatter.add(source, name, {
      order: [...fields, ...general].map((field) => field.name),
      example: HeliumFrontMatter.GENERAL.includes(name) ? "" : library.examples[currentStyle().id]?.source,
      ...(file && { sample: `${name}: ${file}` }),
    });
    markdownDoc.setValue(added.source);
    goTo(added.line, added.ch);
  }
  $("front-matter-help").onclick = () => openAbout("about-front-matter");
  function setSideTab(tab) {
    state.sideTab = tab;
    for (const b of document.querySelectorAll("[data-side-tab]")) b.classList.toggle("active", b.dataset.sideTab === tab);
    $("style-panel").hidden = tab !== "style";
    $("document-panel").hidden = tab !== "document";
    $("files-panel").hidden = tab !== "files";
    persist();
  }
  for (const b of document.querySelectorAll("[data-side-tab]")) b.onclick = () => setSideTab(b.dataset.sideTab);

  // The options are generated from the @settings comments of the style (see styles.js). They are rebuilt only
  // when those change.
  let panelKey = null;
  let styleRows = []; // the controls: { setting, input, show(value, text) }, `text` being CSS that is not a value of the setting
  const openSections = new Map(); // section id -> open, as the user left it
  function buildStylePanel() {
    const current = currentStyle();
    showCurrentStyle(current);
    const { sections, errors } = HeliumStyles.parseSettings(styleSheets().style);
    const key = JSON.stringify([current.name, sections, errors]);
    if (key === panelKey) return;
    panelKey = key;

    styleRows = [];
    const panel = $("style-controls");
    panel.textContent = "";

    for (const message of errors) {
      const p = document.createElement("p");
      p.className = "style-error";
      p.textContent = message;
      panel.appendChild(p);
    }

    if (!sections.length) {
      const p = document.createElement("p");
      p.className = "side-note";
      p.textContent = "This style has no options.";
      panel.appendChild(p);
    }

    const { own, common } = HeliumStyles.arrange(sections);
    const heading = (text) => panel.append(Object.assign(document.createElement("h2"), { className: "side-heading", textContent: text }));
    if (own.length) {
      heading(`${current.name.replace(/ \(.*\)$/, "")} options`);
      for (const section of own) {
        if (own.length > 1 && section.settings.length > 1) panel.append(note("control-heading", section.name));
        panel.append(...section.settings.map(settingRow));
      }
    }
    if (common.length) heading("Text and page");
    for (const section of common) {
      const details = document.createElement("details");
      details.open = openSections.get(section.id) ?? section.id !== "code";
      details.ontoggle = () => openSections.set(section.id, details.open);
      const summary = document.createElement("summary");
      summary.textContent = section.name;
      details.append(summary, ...section.settings.map(settingRow));
      panel.appendChild(details);
    }
    showStyleValues();
  }

  const note = (className, textContent) => Object.assign(document.createElement("div"), { className, textContent });

  // Shows what the custom CSS says in the controls, except in the one that is being used
  function showStyleValues() {
    const settings = styleRows.map(({ setting }) => setting);
    const { values, texts } = HeliumStyles.readCss([{ settings }], state.customCss);
    for (const { setting, input, row, show } of styleRows) {
      const other = Object.hasOwn(texts, setting.id) && !Object.hasOwn(values, setting.id) ? texts[setting.id] : undefined;
      row.classList.toggle("changed", Object.hasOwn(texts, setting.id));
      row.title = `${setting.description ? `${setting.description}\n` : ""}--${setting.id}: ${texts[setting.id] ?? (setting.default === null ? "not set" : HeliumStyles.cssValue(setting, setting.default))}`;
      if (input !== document.activeElement || input.type === "checkbox") show(other === undefined ? values[setting.id] ?? setting.default : null, other);
    }
  }

  // Writes the value of an option into the custom CSS. Only the text that differs is replaced, so that the cursor and
  // the undo history of the editor stay.
  function setOption(setting, value) {
    changeCustomCss(HeliumStyles.writeCss(customCssDoc.getValue(), setting, value));
  }
  function changeCustomCss(next) {
    const now = customCssDoc.getValue();
    if (next === now) return;
    if (!customCssDoc.replaceRange) return customCssDoc.setValue(next);
    let start = 0;
    while (start < now.length && now[start] === next[start]) start++;
    let same = 0;
    while (same < Math.min(now.length, next.length) - start && now[now.length - 1 - same] === next[next.length - 1 - same]) same++;
    customCssDoc.replaceRange(next.slice(start, next.length - same), customCssDoc.posFromIndex(start), customCssDoc.posFromIndex(now.length - same));
  }

  function settingRow(setting) {
    if (setting.type === "heading") return note("control-heading", setting.title);
    if (setting.type === "info-text") return note("control-info", setting.description || setting.title);
    const row = document.createElement("label");
    row.className = "control";
    const label = document.createElement("span");
    label.textContent = setting.title;
    const field = document.createElement("span");
    field.className = "field";
    row.append(label, field);

    const apply = (value) => setOption(setting, value);
    let input;
    let show;
    switch (setting.type) {
      case "variable-select":
      case "class-select": {
        input = document.createElement("select");
        for (const option of setting.options) {
          let parent = input;
          if (option.group) {
            parent = [...input.children].find((g) => g.label === option.group);
            if (!parent) input.append((parent = Object.assign(document.createElement("optgroup"), { label: option.group })));
          }
          parent.append(new Option(option.label, option.value));
        }
        // a value from the custom CSS that is not in the list
        const other = new Option("", "");
        other.disabled = true;
        input.onchange = () => apply(input.value);
        show = (value, text) => {
          other.remove();
          if (text === undefined) return void (input.value = value);
          other.textContent = text;
          input.prepend(other);
          other.selected = true;
        };
        break;
      }
      case "variable-color": {
        input = document.createElement("input");
        input.type = "color";
        input.oninput = () => apply(input.value);
        const clear = Object.assign(document.createElement("button"), {
          type: "button", className: "unset-button", textContent: "×", title: "Use the color of the style",
        });
        clear.onclick = (event) => {
          event.preventDefault();
          apply(null);
        };
        if (setting.optional) field.append(clear);
        show = (value, text) => {
          input.value = value ?? "#000000";
          input.classList.toggle("unset", value === null);
          clear.hidden = value === null && text === undefined;
        };
        break;
      }
      case "class-toggle":
        input = document.createElement("input");
        input.type = "checkbox";
        input.onchange = () => apply(input.checked);
        show = (value) => (input.checked = value ?? setting.default);
        break;
      case "variable-number-slider": {
        input = document.createElement("input");
        input.type = "range";
        Object.assign(input, { min: setting.min, max: setting.max, step: setting.step });
        const shown = Object.assign(document.createElement("span"), { className: "slider-value" });
        input.oninput = () => {
          shown.textContent = `${input.valueAsNumber}${setting.format}`;
          apply(input.valueAsNumber);
        };
        show = (value, text) => {
          input.value = value ?? setting.default;
          shown.textContent = text ?? `${value}${setting.format}`;
        };
        field.append(input, shown);
        break;
      }
      case "variable-text":
        input = document.createElement("input");
        input.type = "text";
        input.oninput = () => apply(input.value);
        show = (value, text) => (input.value = text ?? value);
        break;
      case "variable-length": {
        input = document.createElement("input");
        Object.assign(input, { type: "text", className: "length-input", spellcheck: false, autocomplete: "off", autocapitalize: "off" });
        const message = Object.assign(document.createElement("small"), { className: "length-error" });
        message.setAttribute("role", "status");
        row.append(message);
        let current = ""; // what the CSS has
        const mark = (error) => {
          input.setAttribute("aria-invalid", Boolean(error));
          message.textContent = error ?? "";
        };
        // While somebody types, only what is a length with its unit goes into the CSS (the 1 of `1in` is not 1mm).
        // A number alone, and the mark for anything else, come at the end.
        const take = () => {
          const { value, error } = input.value.trim() || !setting.optional ? HeliumStyles.typedLength(setting, input.value, current) : { value: null };
          if (error) return error;
          mark();
          current = value ?? "";
          apply(value);
        };
        input.oninput = () => /[a-z)]\s*$/i.test(input.value) && take();
        input.onblur = () => {
          if (!input.value.trim() && !setting.optional) return showStyleValues();
          const error = input.value === current ? null : take();
          if (error) mark(error);
          else showStyleValues();
        };
        input.onkeydown = (event) => {
          if (event.key === "Enter") input.blur();
          const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (!direction) return;
          event.preventDefault();
          const value = HeliumStyles.stepLength(setting, HeliumStyles.typedLength(setting, input.value, current).value ?? current, direction);
          if (value === undefined) return;
          input.value = value;
          take();
        };
        show = (value, text) => {
          current = text ?? value ?? "";
          input.value = current;
          input.placeholder = setting.optional ? "—" : "";
          mark(text === undefined ? null : "Not a length, such as 25mm or 1in");
        };
        break;
      }
      default: {
        input = document.createElement("input");
        input.type = "number";
        if (Number.isFinite(setting.min)) input.min = setting.min;
        if (Number.isFinite(setting.max)) input.max = setting.max;
        input.step = setting.step;
        input.oninput = () => {
          if (setting.optional && input.value === "") return apply(null);
          const v = HeliumStyles.check(setting, input.valueAsNumber);
          if (v !== undefined) apply(v);
        };
        input.onblur = showStyleValues; // (what was typed can be out of range)
        const unit = setting.format ? document.createTextNode(` ${setting.format}`) : null;
        field.append(input, ...(unit ? [unit] : []));
        show = (value, text) => {
          input.value = value ?? "";
          input.placeholder = text ?? (setting.optional ? "—" : ""); // such as `1.2cm` from the custom CSS
          if (unit) unit.textContent = text === undefined ? ` ${setting.format}` : "";
        };
      }
    }
    if (!input.parentNode) field.prepend(input);
    styleRows.push({ setting, input, row, show });
    return row;
  }

  function rebuildStylePanel() {
    panelKey = null;
    buildStylePanel();
  }

  $("reset-style").onclick = () => {
    changeCustomCss(HeliumStyles.resetCss(HeliumStyles.parseSettings(styleSheets().style).sections, state.customCss));
  };
  $("open-custom-css").onclick = () => {
    setSourceView("custom-css");
    if (!narrow.matches) return editor.focus();
    workspace.classList.remove("drawer-open");
    if (workspace.dataset.layout === "pdf") setLayout("editor");
  };
  $("css-example").onclick = () => {
    const css = customCssDoc.getValue().trimEnd();
    changeCustomCss(`${css}${css ? "\n\n" : ""}/* The headings of the sections, and a class of your own: [some words]{.key} */
main h2 { color: #8b1e3f; }
.key { font-weight: bold; }
`);
  };

  // ---------- styles (styles/*.css, and the document's own) ----------

  // The choice is the @import in the custom CSS, and nothing else. What the chooser shows: [{ path, id, name,
  // description, own }]; a file of the document comes before the style of the Studio with its name.
  function styleChoices() {
    const own = [...workspaceAssets].filter(([path]) => HeliumAssets.isStyleFile(path) && path !== "blocks.css")
      .map(([path, { contents }]) => {
        const about = HeliumStyles.describe(new TextDecoder().decode(HeliumAssets.decode(contents)));
        return { path, name: path, ...about, own: true };
      });
    return [...own, ...library.styles.filter(({ file }) => !own.some(({ path }) => path === file)).map((style) => ({ ...style, path: style.file }))];
  }
  function currentStyle() {
    const path = HeliumImports.chosen(state.customCss);
    return styleChoices().find((choice) => choice.path === path) ?? { path, name: path, description: styleSheets().errors[0] ?? "", own: true };
  }
  const shownFields = () => HeliumPipeline.shownBy(styleSheets());

  // the first page of the example, see scripts/style-previews.js; for the examples one with its own CSS
  const hasOwnCss = (id) => library.examples[id].customCss.trim() !== `@import "${id}.css";`;
  const previewOf = ({ id, own }, kind = "style") =>
    (own ? "" : `styles/previews/${id}${kind === "examples" && hasOwnCss(id) ? "-example" : ""}.png`);

  function showCurrentStyle(style) {
    $("style-name").textContent = style.name;
    $("style-description").textContent = style.description ?? "";
    const image = $("style-image");
    image.hidden = !previewOf(style);
    if (previewOf(style) && image.getAttribute("src") !== previewOf(style)) image.src = previewOf(style);
  }

  function chooseStyle({ path }) {
    $("style-dialog").close();
    changeCustomCss(HeliumImports.choose(customCssDoc.getValue(), path));
  }

  // A dialog with a card for each choice: a picture, a name and a line of text
  function chooseCard(kind, choices, isCurrent, texts, choose) {
    const dialog = $(`${kind}-dialog`);
    const grid = $(`${kind}-grid`);
    grid.replaceChildren(...choices.map((choice) => {
      const card = Object.assign(document.createElement("button"), { type: "button", className: "style-card" });
      if (isCurrent(choice)) card.setAttribute("aria-current", "true");
      const [name, text] = texts(choice);
      const src = previewOf(choice, kind);
      card.append(
        src ? Object.assign(document.createElement("img"), { src, alt: "", width: 150, height: 212 })
          : Object.assign(document.createElement("code"), { className: "style-file", textContent: choice.path }),
        Object.assign(document.createElement("strong"), { textContent: name }),
        Object.assign(document.createElement("small"), { textContent: text ?? "" }),
      );
      card.onclick = () => choose(choice);
      return card;
    }));
    dialog.onclick = (event) => {
      if (event.target === dialog) dialog.close(); // the backdrop
    };
    dialog.showModal();
    grid.querySelector("[aria-current]")?.focus();
  }

  $("style-button").onclick = () => {
    const { path } = currentStyle();
    chooseCard("style", styleChoices(), (choice) => choice.path === path, ({ name, description }) => [name, description], chooseStyle);
  };
  $("style-add").onclick = () => $("style-input").click();
  $("style-input").onchange = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    try {
      await addStyles([{ path: file.name, text: await file.text() }]);
    } catch (error) {
      alert(`The style could not be added. ${error.message}`);
    }
  };
  $("style-download").onclick = () => {
    const { path } = currentStyle();
    const file = styleSheets().files.find((entry) => entry.path === path);
    if (file) download(path.split("/").pop(), file.css, "text/css");
  };
  // Puts style sheets into the files of the document and chooses the first
  async function addStyles(files) {
    await assetReady;
    const wrong = files.find(({ path }) => !HeliumAssets.isStyleFile(path));
    if (wrong) throw new Error(`${wrong.path} cannot be the name of a style`);
    const replaced = files.filter(({ path }) => workspaceAssets.has(path)).map(({ path }) => path);
    if (replaced.length && !confirm(`Replace ${replaced.join(", ")} in the files of this document?`)) return;
    await setWorkspaceFiles(await Promise.all(files.map(({ path, text }) => HeliumAssets.asset(path, new TextEncoder().encode(text)))), false);
    chooseStyle(files[0]);
  }

  // ---------- examples ----------

  const exampleFiles = (id) => HeliumAssets.fromTexts(library.examples[id].assets);
  // The style whose example the text of the document is, not edited
  const openExample = () => library.styles.find(({ id }) => library.examples[id].source === markdownDoc.getValue());

  // Is there something that opening another document would lose? The choice of a style and its options do not count.
  async function isOwnDocument() {
    const example = openExample();
    const { sections } = HeliumStyles.parseSettings(styleSheets().style);
    const rulesOf = (css) => HeliumStyles.resetCss(sections, HeliumImports.choose(css, HeliumImports.DEFAULT)).trim();
    if (!example || rulesOf(state.customCss) !== rulesOf(library.examples[example.id].customCss)) return true;
    const known = new Set((await exampleFiles(example.id)).map(({ path, id }) => `${path} ${id}`));
    return [...workspaceAssets.values()].some(({ path, id }) => !known.has(`${path} ${id}`));
  }

  async function loadExample({ id }) {
    $("examples-dialog").close();
    $("workspace").classList.remove("drawer-open");
    try {
      await assetReady;
      if (await isOwnDocument() && !confirm("Replace the current document, its custom CSS and its files with the example?")) return;
      await setWorkspaceFiles(await exampleFiles(id), true);
    } catch (error) {
      alert(`The example could not be opened: ${error.message}`);
      return;
    }
    applyWorkspace({ source: library.examples[id].source, customCss: library.examples[id].customCss });
    setSourceView("markdown");
    compile();
  }

  const exampleTitle = ({ id, name }) => {
    const { title, subject } = HeliumMarkdown.splitFrontMatter(library.examples[id].source).meta;
    return title ?? subject ?? name;
  };
  $("examples-btn").onclick = $("examples-link").onclick = () => {
    const open = openExample();
    chooseCard("examples", library.styles, (choice) => choice === open, (choice) => [exampleTitle(choice), choice.name], loadExample);
  };

  // ---------- the syntax ----------

  function showSyntax(open) {
    $("syntax-help").hidden = !open;
    $("syntax-btn").setAttribute("aria-expanded", String(open));
    if (open && !$("syntax-groups").childElementCount) {
      const make = (tag, className, textContent) => Object.assign(document.createElement(tag), { className, textContent });
      for (const { name, note, entries } of HeliumSyntaxHelp.GROUPS) {
        const group = make("section", "syntax-group", "");
        group.append(make("h3", "", name), ...(note ? [make("p", "", note)] : []), ...entries.map((entry) => {
          const button = Object.assign(make("button", "syntax-entry", ""), { type: "button" });
          button.append(make("span", "", entry.name), make("code", "", entry.text), ...(entry.note ? [make("small", "", entry.note)] : []));
          button.onclick = () => insertSyntax(entry);
          return button;
        }));
        $("syntax-groups").append(group);
      }
    }
    editor.refresh();
  }
  function insertSyntax({ text, block, field }) {
    if (field) return openField(field);
    if (!block) editor.replaceSelection(text);
    else {
      const at = HeliumSyntaxHelp.place(markdownDoc.getValue(), editor.getCursor().line, text);
      editor.setCursor({ line: at.line, ch: at.ch });
      editor.replaceSelection(at.text);
      editor.setCursor(at.cursor);
      editor.scrollIntoView(at.cursor, 60);
    }
    if (!narrow.matches) editor.focus(); // (on a phone that would bring up the keyboard)
  }
  $("syntax-btn").onclick = () => showSyntax($("syntax-help").hidden);
  $("syntax-close").onclick = () => showSyntax(false);

  // ---------- compile ----------

  let compiling = false;
  const BUSY_DELAY_MS = 400;
  let busyTimer = 0;
  let pendingCompile = false;
  // umbruch runs as WebAssembly in a worker (viewer-worker.js): it lays the document out, and paints the pages from
  // that layout with Vello CPU. The PDF is made only when it is downloaded, from the same layout.
  // `?gpu` paints with Vello GPU instead, on this thread (gpu-viewer.js), if the build has it.
  const viewer = new URLSearchParams(location.search).has("gpu")
    ? HeliumGpuViewer.create()
    : HeliumViewer.create({ startWorker: () => new Worker("viewer-worker.js", { type: "module" }) });
  let pageSizes = []; // [width, height] of every page of the loaded document, in CSS pixels at 100%
  let lastHtml = null; // what the viewer has loaded: to load it again if a later document crashes the renderer
  let loading = false; // a layout is under way: what is painted meanwhile would be of the old document
  let pageLinks = []; // the links of each page, see page-links.js
  let laidOutSource = ""; // the Markdown that is on the pages
  let sourceBlocks = []; // where the blocks of the Markdown are, see source-sync.js
  let wordsOfPage = new Map(); // the words of the pages of this layout that were asked for
  let syncPoints = []; // [{ line, page, y }] by line, and by position in the document (y in CSS pixels on the page)
  let syncFollows = true; // false once the preview has been scrolled by hand, until the editor scrolls again

  async function layOut(html, source) {
    if (!viewer.loaded) setStatus("Loading the renderer…");
    loading = true;
    const started = performance.now();
    try {
      const result = await viewer.load(html);
      latency?.layout(started, performance.now());
      lastHtml = html;
      pageSizes = result.sizes;
      docNumber++;
      loadedAt = performance.now();
      for (const slot of pageSlots) clearText(slot);
      syncPoints = HeliumScrollMap.syncPoints(result.blocks);
      laidOutSource = source;
      sourceBlocks = HeliumSourceSync.sourceBlocks(result.blocks);
      wordsOfPage = new Map();
      pageLinks = HeliumPageLinks.byPage(result.links, result.sizes);
      return { ok: true, pages: result.pages, log: result.log, ms: result.ms };
    } catch (err) {
      // the pages on screen can be painted again (scrolling, zooming) once their document is back
      if (!viewer.loaded && lastHtml !== null) await viewer.load(lastHtml).catch(() => {});
      return { ok: false, error: String(err?.message ?? err), log: "", ms: 0 };
    } finally {
      loading = false;
    }
  }

  async function compile() {
    clearTimeout(autoTimer);
    if (compiling) {
      pendingCompile = true;
      return;
    }
    compiling = true;
    // Delay the progress indicator so quick compiles do not flicker.
    const status = $("compile-status");
    if (!busyTimer && !status.classList.contains("compiling")) {
      busyTimer = setTimeout(() => {
        busyTimer = 0;
        status.classList.add("compiling");
      }, BUSY_DELAY_MS);
    }

    viewer.start(); // the module can download while the citations and the files are prepared
    await assetReady;
    // Google Fonts that the style names are fetched (once, then cached) and embedded for the renderer
    const source = markdownDoc.getValue();
    const { html, errors: markdownErrors, references } = await buildOutput();
    showMissingFiles(references);
    const fonts = await HeliumFonts.embed(html);
    const result = await layOut(fonts.html, source);
    if (markdownErrors.length || fonts.warnings.length) {
      result.log = [...markdownErrors.map((e) => `[WARN markdown] ${e}`), ...fonts.warnings.map((e) => `[WARN fonts] ${e}`), result.log]
        .filter(Boolean)
        .join("\n");
    }

    if (result.ok) {
      $("download").disabled = false;
      try {
        drawPages();
        if (syncFollows) syncPreview();
        // the next layout waits for the pages in view, or steady typing would never show any
        const painted = await paintPages();
        if (paintError?.doc === docNumber) throw new Error(paintError.message);
        setStatus(`Layout ${(result.ms / 1000).toFixed(2)} s, paint of the visible pages ${(painted / 1000).toFixed(2)} s`);
        $("pdf-viewer").classList.remove("stale");
      } catch (err) {
        Object.assign(result, { ok: false, error: `Could not display the preview: ${err.message}` });
      }
    }
    showLogs(result);
    if (!result.ok) {
      setStatus("Compile failed");
      toggleLogs(true);
      paintPages(); // what was scrolled into view during the layout, from the document that is still there
    }

    compiling = false;
    if (pendingCompile) {
      pendingCompile = false;
      compile();
    } else {
      clearTimeout(busyTimer);
      busyTimer = 0;
      status.classList.remove("compiling");
    }
  }

  function setStatus(text) {
    $("compile-status").textContent = text;
  }

  // ---------- preview ----------

  // Every page is a box of its final size, so the layout and the scroll position hold, with one tile canvas in
  // it that holds just the part of the page that is in view (and half a screen around it), painted at the
  // device's resolution. At 100% that is the whole page; zoomed far in, a whole page would be far larger than
  // a canvas can be, and the tile is all that exists. Pages far away have no tile (a long document at 2x would
  // otherwise hold gigabytes of canvases).
  //
  // The worker paints one tile at a time, and only then is the next one chosen, so what has scrolled out of
  // view meanwhile is not painted. The old tile stays, stretched if need be, until the new one is there.
  //
  // Zooming resizes the boxes at once, with the tiles stretched, and paints sharp tiles when the gesture
  // has paused: that is what makes pinching and animated zooming smooth.
  const ZOOM_MIN = 0.1;
  const ZOOM_MAX = 32;
  const MAX_TILE = 4096; // device pixels on a side
  // Device pixels in a tile, which is kept as a canvas, 4 bytes a pixel, for each page near the view: on a
  // phone, whose screen is at 3 pixels per CSS pixel, half a screen around the view would be tens of MB each.
  const MAX_TILE_AREA = window.matchMedia("(pointer: coarse)").matches ? 4e6 : MAX_TILE * MAX_TILE;
  let tiledSlots = new Set(); // the slots that have a tile, so that the others need not be looked at
  let pageSlots = []; // per page: { box, canvas, text, links, width, height (CSS pixels at 100%), scale, tile }
  let docNumber = 0; // bumped for every document that is loaded
  let loadedAt = 0; // when that was
  let zooming = false; // a zoom gesture is under way: the tiles are not repainted until it pauses
  let zoomTimer = 0;
  let pagesBox = null; // the box that holds the page boxes
  let zoomGesture = null; // the anchor of the zoom gesture under way

  const clampZoom = (zoom) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

  // `available` is the room for a page: the viewer's size minus its padding. It is read once for all
  // the pages, because reading it for each page right after resizing the one before forces the browser
  // to lay out the document again every time.
  function pageScale(width, height, available) {
    if (state.zoom === "fit-width") return clampZoom(Math.max(0.25, available.width / width));
    if (state.zoom === "fit-page") {
      return clampZoom(Math.max(0.25, Math.min(available.width / width, available.height / height)));
    }
    return clampZoom(Number(state.zoom));
  }

  // A point in the viewer as a page and a position in it, to put the same point back under the same
  // spot of the screen after the pages have been resized.
  function pageAnchor(clientX, clientY) {
    if (!pageSlots.length) return null;
    // the pages are in order, so the nearest one is found by bisection, not by looking at every page
    const next = pageAt(clientY);
    let best = null;
    for (const index of [next - 1, next]) {
      if (index < 0 || index >= pageSlots.length) continue;
      const r = pageSlots[index].box.getBoundingClientRect();
      const gap = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      if (!best || gap < best.gap) best = { index, gap, r };
    }
    const { r } = best;
    return { index: best.index, fx: (clientX - r.left) / (r.width || 1), fy: (clientY - r.top) / (r.height || 1), clientX, clientY };
  }

  // The first page that ends below `y` (in client coordinates), or the last page.
  function pageAt(y) {
    let lo = 0;
    let hi = pageSlots.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pageSlots[mid].box.getBoundingClientRect().bottom < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function restoreAnchor(anchor) {
    if (!anchor || !pageSlots[anchor.index]) return;
    const container = $("pdf-viewer");
    const r = pageSlots[anchor.index].box.getBoundingClientRect();
    container.scrollLeft += r.left + anchor.fx * r.width - anchor.clientX;
    container.scrollTop += r.top + anchor.fy * r.height - anchor.clientY;
  }

  // The page boxes, at the scale of the zoom setting; the tiles they hold are stretched to match.
  function layoutPages() {
    const container = $("pdf-viewer");
    const available = { width: container.clientWidth - 32, height: container.clientHeight - 32 };
    const before = pageSlots;
    const slots = [];
    for (let i = 0; i < pageSizes.length; i++) {
      const [width, height] = pageSizes[i]; // CSS pixels
      let slot = before[i];
      if (!slot) {
        const box = document.createElement("div");
        box.className = "pdf-page";
        const canvas = document.createElement("canvas");
        canvas.className = "pdf-tile";
        const text = document.createElement("div");
        text.className = "pdf-text";
        const links = document.createElement("div");
        links.className = "pdf-links";
        box.append(canvas, text, links);
        slot = { box, canvas, text, links, tile: null, textOf: null };
      }
      Object.assign(slot, { width, height, scale: pageScale(width, height, available) });
      const w = `${width * slot.scale}px`;
      const h = `${height * slot.scale}px`;
      if (slot.cssWidth !== w || slot.cssHeight !== h) {
        slot.box.style.width = slot.cssWidth = w;
        slot.box.style.height = slot.cssHeight = h;
      }
      HeliumTextLayer.setZoom(slot.text, slot.scale);
      placeTile(slot);
      slots.push(slot);
    }
    pageSlots = slots;
    for (const slot of before.slice(slots.length)) dropTile(slot);
    // the pages are in a box of their own, which a pinch moves and scales as a whole (see below)
    pagesBox ??= Object.assign(document.createElement("div"), { className: "pages" });
    if (pagesBox.parentNode !== container) container.replaceChildren(pagesBox);
    if (pagesBox.children.length !== slots.length) pagesBox.replaceChildren(...slots.map((slot) => slot.box));
  }

  function placeTile(slot) {
    const { tile, canvas } = slot;
    if (!tile) return;
    const r = slot.scale / tile.scale; // the tile was painted at another scale if the zoom has changed since
    canvas.style.left = `${tile.x * r}px`;
    canvas.style.top = `${tile.y * r}px`;
    canvas.style.width = `${tile.w * r}px`;
    canvas.style.height = `${tile.h * r}px`;
  }

  function dropTile(slot) {
    tiledSlots.delete(slot);
    slot.tile = null;
    slot.canvas.width = 1; // frees the bitmap
    slot.canvas.height = 1;
    slot.canvas.style.width = slot.canvas.style.height = "0px";
    slot.links.replaceChildren();
    // the text stays while some of it is selected, so that a selection over many pages can be copied
    if (!HeliumTextLayer.selected(slot.text)) clearText(slot);
  }

  function clearText(slot) {
    if (slot.textOf === null) return;
    HeliumTextLayer.clear(slot.text);
    slot.textOf = null;
  }

  // Puts the links of a page over it, when it is painted: like the tile, they are there for the pages near the view.
  function showLinks(slot, links) {
    slot.links.replaceChildren(...links.map(({ place, url, target, label }) => {
      const el = document.createElement(url ? "a" : "button");
      if (url) Object.assign(el, { href: url, title: url, target: "_blank", rel: "noopener noreferrer", draggable: false });
      else Object.assign(el, { type: "button", ariaLabel: label, onclick: () => scrollToPlace(target) });
      el.className = "pdf-link";
      Object.assign(el.style, place);
      return el;
    }));
  }

  // Puts the text of the painted pages over them, and that of the pages that a selection reaches over. That can wait
  // for a pause in the typing.
  const TEXT_DELAY_MS = 500;
  let addingText = false;
  async function addText() {
    if (addingText) return;
    addingText = true;
    try {
      while (!loading && !zooming && viewer.loaded) {
        const doc = docNumber;
        const wait = loadedAt + TEXT_DELAY_MS - performance.now();
        if (wait > 0) {
          await new Promise((resolve) => setTimeout(resolve, wait));
          continue;
        }
        const wanted = (slot) => slot.tile?.doc === doc || HeliumTextLayer.selected(slot.text);
        const index = pageSlots.findIndex((slot) => slot.textOf !== doc && wanted(slot));
        if (index < 0) {
          for (const slot of pageSlots) if (slot.textOf !== null && !wanted(slot)) clearText(slot);
          break;
        }
        const slot = pageSlots[index];
        const { runs, code } = await viewer.text(index);
        if (doc !== docNumber || pageSlots[index] !== slot) continue;
        slot.textOf = doc;
        HeliumTextLayer.fill(slot.text, HeliumTextLayer.lines(runs, code), index, pageSizes[index]);
      }
    } catch (err) {
      console.warn("The text of a page is not available:", err); // the page can still be read
    } finally {
      addingText = false;
    }
  }

  // Scrolls the preview to a place on a page, sideways only if that is out of view.
  function scrollToPlace({ page, x, y }) {
    const slot = pageSlots[page];
    if (!slot) return;
    const container = $("pdf-viewer");
    const view = container.getBoundingClientRect();
    const box = slot.box.getBoundingClientRect();
    const left = box.left + x * slot.scale - view.left;
    container.scrollTop += box.top + y * slot.scale - view.top - 24;
    if (left < 0 || left > view.width / 2) container.scrollLeft += left - 16;
  }

  // Puts the page boxes in place, keeping the reading position, and paints those in view.
  function drawPages() {
    if (!pageSizes.length) return;
    const view = $("pdf-viewer").getBoundingClientRect();
    const anchor = pageAnchor(view.left + view.width / 2, view.top + 1);
    layoutPages();
    restoreAnchor(anchor);
    paintPages();
  }

  // The tile to paint next, as { slot, region, tile, visible }, or null if all are good.
  function nextTile() {
    const dpr = window.devicePixelRatio || 1;
    const view = $("pdf-viewer").getBoundingClientRect();
    const key = (slot) => `${docNumber}:${slot.scale}:${dpr}`;

    // for the pages near the view: what is in view, what to have painted, and how far they are from it
    const info = new Map();
    for (let i = pageAt(view.top - view.height / 2); i < pageSlots.length; i++) {
      const r = pageSlots[i].box.getBoundingClientRect();
      if (r.top > view.bottom + view.height / 2) break;
      const distance = Math.max(0, r.top - view.bottom, view.top - r.bottom);
      info.set(i, { ...HeliumTiles.plan(r, view, dpr, { side: MAX_TILE, area: MAX_TILE_AREA }), distance });
    }

    for (const slot of [...tiledSlots]) {
      const r = slot.box.getBoundingClientRect();
      if (Math.max(0, r.top - view.bottom, view.top - r.bottom) > 3 * view.height) dropTile(slot);
    }

    const describe = (i) => {
      const slot = pageSlots[i];
      const { visible, ahead } = info.get(i);
      const { x, y, w, h } = HeliumTiles.tileFor(ahead, dpr);
      return {
        slot,
        visible: Boolean(visible),
        region: { index: i, scale: slot.scale * dpr, x: x * dpr, y: y * dpr, width: Math.round(w * dpr), height: Math.round(h * dpr) },
        tile: { key: key(slot), scale: slot.scale, x, y, w, h },
      };
    };
    // a page needs painting if it has no sharp tile or the view has come near the edge of its tile
    const stale = (i) => {
      const { tile } = pageSlots[i];
      const { slack } = info.get(i);
      return !tile || tile.key !== key(pageSlots[i]) || (slack && !HeliumTiles.covers(tile, slack));
    };
    const todo = [...info.keys()]
      .filter((i) => info.get(i).ahead && stale(i))
      .sort((a, b) => info.get(a).distance - info.get(b).distance || a - b);

    return todo.length ? describe(todo[0]) : null;
  }

  // Paints the tiles that are missing or out of date, those in view first. The promise resolves, with the
  // milliseconds that painting took, once everything in view is painted; the pages around it follow.
  let painting = null; // { done, resolve, ms } while the loop below runs, `resolve` until the view is painted
  let paintError = null; // { doc, message }: a document that cannot be painted is not tried again on every scroll
  function paintPages() {
    if (painting) return painting.done; // the loop looks at the view again after every tile
    const run = { ms: 0 };
    run.done = new Promise((resolve) => (run.resolve = resolve));
    painting = run;
    paintLoop(run); // (may be over at once)
    return run.done;
  }

  async function paintLoop(run) {
    try {
      for (;;) {
        if (loading || zooming || !viewer.loaded || paintError?.doc === docNumber) break; // painted when that is over
        const next = nextTile();
        if (!next?.visible) run.resolve(run.ms);
        if (!next) break;
        const { slot, region, tile, visible } = next;
        const doc = docNumber;
        let result;
        try {
          result = await viewer.paint(region);
        } catch (err) {
          paintError = { doc, message: err.message };
          setStatus(`A page could not be painted: ${err.message}`);
          break;
        }
        const { bitmap, ms } = result;
        if (visible) run.ms += ms;
        if (doc === docNumber && pageSlots[region.index] === slot) {
          slot.canvas.width = region.width;
          slot.canvas.height = region.height;
          slot.canvas.getContext("2d").drawImage(bitmap, 0, 0);
          if (slot.tile?.doc !== doc) showLinks(slot, pageLinks[region.index]);
          slot.tile = { ...tile, doc };
          tiledSlots.add(slot);
          placeTile(slot);
        }
        bitmap.close();
      }
    } finally {
      painting = null;
      run.resolve(run.ms);
      addText();
    }
  }

  HeliumTextLayer.watchSelection();
  document.addEventListener("selectionchange", () => {
    if (pagesBox && !document.getSelection().isCollapsed && HeliumTextLayer.selected(pagesBox)) addText();
  });
  // "select all" after a click in the preview is about the document
  let clickedPreview = false;
  document.addEventListener("pointerdown", (event) => (clickedPreview = $("pdf-viewer").contains(event.target)), true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "a" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (!clickedPreview || !pagesBox || document.activeElement !== document.body) return;
    event.preventDefault();
    document.getSelection().selectAllChildren(pagesBox);
  });

  let scrollFrame = 0;
  $("pdf-viewer").addEventListener("scroll", () => {
    if (scrollFrame || zooming) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      paintPages();
    });
  });

  // ---------- scroll sync ----------

  // The editor drives the preview: the line at the top of the editor is put at the top of the preview.
  // Every block of the Markdown carries the lines it came from (`data-src-line`, `data-src-end`) and the
  // layout says where each one was put, on which pages, so a line is found in the preview by
  // interpolating between the blocks that surround it.

  // where a point is in the scrolled content of the preview, in pixels
  function previewY(point) {
    const slot = pageSlots[point.page];
    if (!slot) return null;
    const container = $("pdf-viewer");
    return slot.box.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop + point.y * slot.scale;
  }

  const previewYOfLine = (line) => HeliumScrollMap.yOfLine(syncPoints, line, previewY);
  const lineAtPreviewY = (y) => HeliumScrollMap.lineAtY(syncPoints, y, previewY);
  const editorTopLine = (info) =>
    HeliumScrollMap.lineAtEditorHeight(
      info.top,
      (height) => editor.lineAtHeight(height, "local"),
      (line) => editor.heightAtLine(line, "local"),
    );

  // Puts the preview where `line` of the source is (by default the line at the top of the editor).
  function syncPreview(line = null) {
    if (!state.scrollSync || zooming || sourceView !== "markdown" || !pageSlots.length) return;
    const container = $("pdf-viewer");
    if (!container.clientHeight) return; // not shown
    const info = editor.getScrollInfo();
    const max = Math.max(0, container.scrollHeight - container.clientHeight);
    let target;
    if (line !== null) target = line <= 0 ? 0 : previewYOfLine(line);
    else if (info.top <= 0) target = 0;
    else if (info.top + info.clientHeight >= info.height - 2) target = max; // both ends meet
    else target = previewYOfLine(editorTopLine(info));
    if (target === null || target === undefined) return;
    container.scrollTop = Math.min(max, Math.max(0, target));
  }

  let syncFrame = 0;
  let jumpedAt = -Infinity; // when a jump scrolled the editor, which the preview does not follow
  editor.on("scroll", () => {
    if (!state.scrollSync || syncFrame || performance.now() < jumpedAt + 400) return;
    syncFollows = true;
    syncFrame = requestAnimationFrame(() => {
      syncFrame = 0;
      syncPreview();
    });
  });
  const syncButton = $("sync-btn");
  syncButton.setAttribute("aria-pressed", String(state.scrollSync));
  syncButton.onclick = () => {
    state.scrollSync = !state.scrollSync;
    syncButton.setAttribute("aria-pressed", String(state.scrollSync));
    persist();
    if (state.scrollSync) {
      syncFollows = true;
      syncPreview();
    }
  };
  // the preview is the reader's when they scroll it themselves
  for (const type of ["wheel", "pointerdown", "touchstart", "keydown"]) {
    $("pdf-viewer").addEventListener(type, () => (syncFollows = false), { passive: true });
  }

  // ---------- from the preview to the source and back ----------

  function wordsOf(page) {
    if (!wordsOfPage.has(page)) {
      wordsOfPage.set(page, viewer.text(page).then(({ runs, code }) => HeliumSourceSync.pageWords(HeliumTextLayer.lines(runs, code), page)));
    }
    return wordsOfPage.get(page);
  }
  const MARK_MS = 1800;

  // Puts the cursor at a place in the Markdown, in the middle of the editor, and marks the word.
  function showInEditor(found) {
    const text = markdownDoc.getValue();
    const [from, to] = [found.from, found.to].map((at) => HeliumSourceSync.moved(laidOutSource, text, at));
    jumpedAt = performance.now();
    syncFollows = false; // the preview stays where it was clicked
    if (sourceView !== "markdown") setSourceView("markdown");
    if (shownLayout(state.layout) === "pdf") setLayout(narrow.matches ? "editor" : "split");
    const before = text.slice(0, from).split("\n");
    const place = { line: before.length - 1, ch: before.at(-1).length };
    editor.setCursor(place);
    editor.scrollIntoView(place, editor.getScrollInfo().clientHeight / 3);
    if (plainEditor) editor.mark(from, to, MARK_MS); // not focused, which would open the keyboard
    else {
      editor.focus();
      for (const old of markdownDoc.getAllMarks()) if (old.className === "jump-mark") old.clear();
      const mark = markdownDoc.markText(place, { line: place.line, ch: place.ch + Math.max(1, to - from) }, { className: "jump-mark" });
      setTimeout(() => mark.clear(), MARK_MS);
    }
  }

  // Shows a place on a page, in the upper part of the preview if it is not in view, and marks it.
  function showOnPage({ page, x, y, width, height }) {
    const slot = pageSlots[page];
    const view = $("pdf-viewer").getBoundingClientRect();
    const box = slot.box.getBoundingClientRect();
    const top = box.top + y * slot.scale;
    syncFollows = false;
    if (top < view.top + 8 || top + height * slot.scale > view.bottom - 8 || box.left + x * slot.scale < view.left || box.left + (x + width) * slot.scale > view.right) {
      scrollToPlace({ page, x, y: y - view.height / 3 / slot.scale });
    }
    const mark = Object.assign(document.createElement("div"), { className: "pdf-mark" });
    const percent = (length, whole) => `${(100 * length) / whole}%`;
    Object.assign(mark.style, { left: percent(x - 1, slot.width), top: percent(y, slot.height), width: percent(width + 2, slot.width), height: percent(height, slot.height) });
    for (const old of pagesBox.querySelectorAll(".pdf-mark")) old.remove();
    slot.box.append(mark);
    setTimeout(() => mark.remove(), MARK_MS);
  }

  // A jump looks at the document that is on the pages, whose text can be a little behind that of the editor.
  async function jump(find, show) {
    try {
      while (loading) await new Promise((resolve) => setTimeout(resolve, 30));
      if (!viewer.loaded || !pageSlots.length) return;
      const doc = docNumber;
      const found = await find({ source: laidOutSource, blocks: sourceBlocks, wordsOf, pages: pageSizes.length });
      if (found && doc === docNumber) show(found);
    } catch (err) {
      console.warn("The place could not be found:", err); // both sides stay as they are
    }
  }

  function jumpFromPreview(event) {
    if (event.target.closest(".pdf-link")) return;
    const page = pageSlots.findIndex((slot) => slot.box.contains(event.target));
    if (page < 0) return;
    const { box, scale } = pageSlots[page];
    const { left, top } = box.getBoundingClientRect();
    const [x, y] = [(event.clientX - left) / scale, (event.clientY - top) / scale];
    jump((layout) => HeliumSourceSync.toSource({ ...layout, page, x, y }), showInEditor);
  }
  // Not every browser makes a "dblclick" of two taps, so these are recognised here.
  let down = null; // the finger on the screen
  let tap = null; // the last tap
  const apart = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  let touched = false;
  $("pdf-viewer").addEventListener("pointerdown", (event) => {
    touched = event.pointerType === "touch";
    down = touched && event.isPrimary ? event : null;
  });
  $("pdf-viewer").addEventListener("pointerup", (event) => {
    if (!down || event.pointerId !== down.pointerId) return;
    const isTap = !zooming && event.timeStamp - down.timeStamp < 300 && apart(event, down) < 10;
    const second = isTap && tap && event.timeStamp - tap.timeStamp < 400 && apart(event, tap) < 30;
    tap = isTap && !second ? event : null;
    if (second) jumpFromPreview(event);
  });
  $("pdf-viewer").addEventListener("dblclick", (event) => {
    if (!touched) jumpFromPreview(event);
  });

  function showInPreview() {
    if (sourceView !== "markdown") return;
    const { line, ch } = editor.getCursor();
    const text = markdownDoc.getValue();
    const at = text.split("\n").slice(0, line).reduce((sum, { length }) => sum + length + 1, ch);
    if (shownLayout(state.layout) === "editor") setLayout(narrow.matches ? "pdf" : "split");
    jump((layout) => HeliumSourceSync.toPage({ ...layout, at: HeliumSourceSync.moved(text, laidOutSource, at) }), showOnPage);
  }
  $("show-in-preview").onclick = showInPreview;

  // ---------- logs ----------

  function showLogs(result) {
    const container = $("logs-entries");
    container.textContent = "";
    const entries = HeliumLog.entries(result.log);
    const missing = HeliumLog.missingCharacters(result.log);
    $("font-notice").hidden = !missing.length;
    $("font-notice").textContent = `No font for ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? ` and ${missing.length - 8} more` : ""}`;
    if (!result.ok) entries.unshift({ level: "error", title: result.error || "Compile failed", text: result.log });

    const add = (level, title, details) => {
      const el = document.createElement("div");
      el.className = `log-entry ${level}`;
      const header = document.createElement("header");
      header.textContent = title;
      el.appendChild(header);
      if (details) {
        const pre = document.createElement("pre");
        pre.textContent = details;
        el.appendChild(pre);
      }
      container.appendChild(el);
    };

    for (const e of entries) add(e.level, e.title ?? (e.level === "error" ? "Error" : "Warning"), e.text);

    $("raw-log").textContent = result.log || "(empty)";

    const errors = entries.filter((e) => e.level === "error").length;
    const warnings = entries.length - errors;
    const count = (n, word) => (n ? [`${n} ${word}${n > 1 ? "s" : ""}`] : []);
    $("logs-count").textContent = [...count(errors, "error"), ...count(warnings, "warning")].join(", ");
    $("logs-btn").classList.toggle("error", errors > 0);
    $("logs-btn").hidden = !entries.length;
    if (!entries.length) toggleLogs(false); // the last problem is fixed
  }

  function toggleLogs(open) {
    $("logs").hidden = !open;
    $("logs-btn").setAttribute("aria-expanded", open);
  }
  $("logs-btn").onclick = () => toggleLogs($("logs").hidden);
  $("font-notice").onclick = () => {
    $("font-notice").hidden = true;
    setLayout(narrow.matches ? "pdf" : "split");
    toggleLogs(true);
  };
  $("logs-close").onclick = () => toggleLogs(false);

  // ---------- toolbar actions ----------

  $("download").onclick = async () => {
    // written from the layout that is on screen, not laid out again
    setStatus("Making the PDF…");
    try {
      download(`${fileStem()}.pdf`, (await viewer.pdf()).pdf, "application/pdf");
      setStatus("");
    } catch (err) {
      setStatus(String(err?.message ?? err));
    }
  };

  $("export-select").onchange = (event) => {
    if (event.target.value) exportAs(event.target.value);
    event.target.value = "";
  };
  function applyWorkspace(changes) {
    if (changes.name !== undefined) {
      $("project-name").value = state.name = changes.name;
      document.title = `${state.name} - Umbruch Studio`;
    }
    if (typeof changes.markdownPreprocessing === "boolean" || changes.source !== undefined) {
      state.markdownPreprocessing = changes.markdownPreprocessing ?? true;
      state.completeHtml = changes.completeHtml ?? (changes.markdownPreprocessing === false);
      updateInputControls();
    }
    if (changes.customCss !== undefined) customCssDoc.setValue(HeliumImports.complete(changes.customCss));
    if (changes.source !== undefined) markdownDoc.setValue(changes.source);
    rebuildStylePanel();
    contentChanged();
  }

  function showWorkspaceFiles() {
    const list = $("workspace-file-list");
    list.replaceChildren();
    $("workspace-file-status").textContent = workspaceAssets.size ? "" : "No workspace files.";
    for (const [path, file] of workspaceAssets) {
      const item = document.createElement("li");
      const name = document.createElement("code");
      name.textContent = path;
      const actions = document.createElement("div");
      actions.className = "reset-row";
      const action = (label, handler) => {
        const button = document.createElement("button");
        button.className = "reset-btn";
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label", `${label} ${path}`);
        button.onclick = handler;
        actions.append(button);
      };
      if (HeliumAssets.isStyleFile(path)) action("Use", () => chooseStyle({ path }));
      else action("Insert", () => {
        const label = path.split("/").pop().replace(/[\\\[\]]/g, "\\$&");
        setSourceView("markdown");
        editor.replaceSelection(`${HeliumAssets.imageType(path) ? "!" : ""}[${label}](${HeliumAssets.href(path)})`);
        editor.focus();
      });
      action("Download", () => download(path.split("/").pop(), HeliumAssets.decode(file.contents), "application/octet-stream"));
      action("Remove", () => {
        if (!confirm(`Remove ${path} from the workspace?`)) return;
        workspaceAssets = new Map([...workspaceAssets].filter(([other]) => other !== path));
        state.assetEntries = state.assetEntries.filter((entry) => entry.path !== path);
        showWorkspaceFiles();
        showStyle();
        contentChanged();
      });
      item.append(name, actions);
      list.append(item);
    }
  }

  async function setWorkspaceFiles(files, replace, check = () => {}) {
    const previous = state.assetEntries;
    const next = new Map(replace ? [] : workspaceAssets);
    for (const file of files) next.set(file.path, file);
    await assetStorage.put(files);
    check();
    if (state.assetEntries !== previous) throw new Error("The workspace changed. Try adding or opening the files again.");
    workspaceAssets = next;
    state.assetEntries = [...next.values()].map(({ path, id }) => ({ path, id }));
    showWorkspaceFiles();
    showStyle();
    contentChanged();
  }

  const prepareFiles = (files) => Promise.all(files.map(({ path, contents }) =>
    HeliumAssets.asset(path, HeliumAssets.decode(contents))));

  async function firstFiles() {
    const files = await exampleFiles("article");
    // kept for the next visit; without that storage (some private windows) the example still shows
    await assetStorage.put(files).catch(() => {});
    const untouched = !store.isDirty(state);
    state.assetEntries = files.map(({ path, id }) => ({ path, id }));
    // the example is not a document to save until it is edited
    if (untouched) store.adopt(state);
    else persist();
    return files;
  }

  assetReady = (firstVisit ? firstFiles() : assetStorage.get(state.assetEntries ?? [])).then((files) => {
    workspaceAssets = new Map(files.map((file) => [file.path, file]));
    showWorkspaceFiles();
    showStyle();
    refreshHtmlView();
  }).catch((error) => { $("workspace-file-status").textContent = `Workspace files could not be loaded. ${error.message}`; });

  $("add-workspace-files").onclick = () => $("workspace-file-input").click();
  function lockFileImports(locked) {
    $("add-workspace-files").disabled = locked;
    $("download-web-images").disabled = locked;
  }

  $("workspace-file-input").onchange = async (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    lockFileImports(true);
    try {
      await assetReady;
      const previous = state.assetEntries;
      const incoming = await Promise.all(files.map(async (file) =>
        HeliumAssets.asset(HeliumAssets.isStyleFile(file.name) ? file.name : `assets/${file.name}`, new Uint8Array(await file.arrayBuffer()))));
      if (state.assetEntries !== previous) throw new Error("The workspace changed. Try adding the files again.");
      const existing = new Set((previous ?? []).map(({ path }) => path));
      const replaced = incoming.filter(({ path }) => existing.has(path)).map(({ path }) => path);
      if (replaced.length && !confirm(`Replace these workspace files?\n${replaced.join("\n")}`)) return;
      // Check the previous references so a failed cache read cannot discard unopened files.
      if (existing.size !== workspaceAssets.size) throw new Error("Reload your project from GitHub before changing its files.");
      await setWorkspaceFiles(incoming, false);
    } catch (error) {
      $("workspace-file-status").textContent = `Could not add workspace files. ${error.message}`;
    } finally {
      lockFileImports(false);
    }
  };

  $("download-web-images").onclick = async () => {
    lockFileImports(true);
    const status = $("workspace-file-status");
    try {
      await assetReady;
      const source = markdownDoc.getValue();
      const entries = state.assetEntries;
      const project = state.githubProject;
      if ((entries?.length ?? 0) !== workspaceAssets.size) {
        throw new Error("Reload your project from GitHub before changing its files.");
      }
      const references = HeliumMarkdown.webImages(source);
      if (!references.length) {
        status.textContent = "No web images found in the Markdown.";
        return;
      }
      status.textContent = "Downloading web images…";
      const { files, paths, failures } = await HeliumAssets.downloadWebImages(
        references.map(({ href }) => href), [...workspaceAssets.keys()],
      );
      const check = () => {
        if (markdownDoc.getValue() !== source || state.assetEntries !== entries || state.githubProject !== project) {
          throw new Error("The workspace changed during the download. Try again.");
        }
      };
      check();
      if (files.length) {
        await setWorkspaceFiles(files, false, check);
        markdownDoc.setValue(HeliumMarkdown.rewriteImages(source, references, paths));
      }
      const reasons = [...new Set(failures.map(({ message }) => message))].join(" ");
      status.textContent = [
        `Saved ${files.length} of ${files.length + failures.length} web images to assets/.`,
        failures.length ? `Original links were kept for ${failures.length} failed downloads. ${reasons}` : "",
      ].filter(Boolean).join(" ");
    } catch (error) {
      status.textContent = `Could not localize web images. ${error.message}`;
    } finally {
      lockFileImports(false);
    }
  };
  $("import-btn").onclick = () => $("import-input").click();
  $("import-input").onchange = async (event) => {
    const list = [...event.target.files];
    event.target.value = "";
    if (!list.length) return;
    try {
      if (list.some((file) => /\.zip$/i.test(file.name))) {
        if (list.length > 1) throw new Error("choose a .zip file on its own");
        const { changes, assets } = HeliumWorkspace.openProject(await HeliumZip.read(new Uint8Array(await list[0].arrayBuffer())), library.files);
        const files = await Promise.all(assets.map(({ path, data }) => HeliumAssets.asset(path, data)));
        if (!confirm(`Replace the current document and its files with the project in ${list[0].name}?`)) return;
        await assetReady;
        await setWorkspaceFiles(files, true);
        applyWorkspace({ customCss: "", ...HeliumWorkspace.adopt(changes, library.files) });
        return;
      }
      const changes = HeliumWorkspace.parse(await Promise.all(list.map(async (f) => ({ name: f.name, text: await f.text() }))));
      if (!confirm(`Replace parts of the current document with ${list.map((f) => f.name).join(", ")}?`)) return;
      if (changes.assets) {
        await assetReady;
        await setWorkspaceFiles(await prepareFiles(changes.assets), true);
      }
      const { sheets, ...document } = HeliumWorkspace.adopt(changes, library.files);
      applyWorkspace(document);
      if (sheets) await addStyles(sheets);
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
  };

  $("project-name").value = state.name;
  $("project-name").oninput = (e) => {
    state.name = e.target.value;
    document.title = `${state.name} - Umbruch Studio`;
    contentChanged();
  };
  document.title = `${state.name} - Umbruch Studio`;

  // ---------- about ----------

  const about = $("about-dialog");
  function openAbout(section) {
    $("workspace").classList.remove("drawer-open");
    about.showModal();
    about.scrollTop = 0;
    if (section) $(section).scrollIntoView();
  }
  for (const id of ["about-btn", "brand", "about-link"]) $(id).onclick = () => openAbout();
  about.onclick = (event) => {
    if (event.target === about) about.close(); // the backdrop
  };

  // ---------- zoom ----------

  const zoomSelect = $("zoom-select");
  const zoomSteps = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];

  function syncZoomSelect() {
    const known = [...zoomSelect.options].some((o) => o.value === state.zoom && o.id !== "zoom-custom");
    const custom = $("zoom-custom");
    if (known) {
      zoomSelect.value = state.zoom;
    } else {
      const percent = Number(state.zoom) * 100;
      custom.value = state.zoom;
      custom.textContent = `${percent >= 10 ? Math.round(percent) : percent.toFixed(1)}%`;
      custom.hidden = false;
      zoomSelect.value = state.zoom;
    }
  }
  syncZoomSelect();

  // The scale of the page nearest the middle of the viewer, as a factor of 100%.
  function effectiveZoom() {
    if (pageSlots.length) {
      const view = $("pdf-viewer").getBoundingClientRect();
      const anchor = pageAnchor(view.left + view.width / 2, view.top + view.height / 2);
      return pageSlots[anchor.index].scale;
    }
    const canvas = document.querySelector(".pdf-page");
    if (!isNaN(Number(state.zoom))) return Number(state.zoom);
    return canvas ? canvas.clientWidth / (595 * (96 / 72)) : 1;
  }

  // Sets a numeric zoom, keeping the point (clientX, clientY) of the screen over the same point of the
  // document, and has the tiles painted sharp once the zooming pauses. 
  function applyZoom(zoom, clientX, clientY) {
    const container = $("pdf-viewer");
    const view = container.getBoundingClientRect();
    clientX ??= view.left + view.width / 2;
    clientY ??= view.top + view.height / 2;
    // Within one gesture the anchor is kept, not taken again from the page as it is now: scroll offsets
    // snap to whole pixels, and that error would otherwise grow with every step.
    const same = zoomGesture && zoomGesture.clientX === clientX && zoomGesture.clientY === clientY && zoomGesture.doc === docNumber;
    const anchor = (zooming && same ? zoomGesture : null) ?? pageAnchor(clientX, clientY);
    zoomGesture = anchor && { ...anchor, doc: docNumber };
    state.zoom = String(clampZoom(zoom));
    syncZoomSelect();
    persist();
    layoutPages();
    restoreAnchor(anchor);
    zooming = true;
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => {
      zooming = false;
      zoomGesture = null;
      paintPages();
    }, 140);
  }

  let zoomAnimation = 0;
  // Zooms to `target` over a short time, around a point of the screen (the middle of the viewer if none).
  function animateZoom(target, clientX, clientY) {
    cancelAnimationFrame(zoomAnimation);
    const from = effectiveZoom();
    const to = clampZoom(target);
    const started = performance.now();
    const DURATION = 160;
    const step = (now) => {
      const t = Math.min(1, (now - started) / DURATION);
      const eased = 1 - (1 - t) ** 3;
      applyZoom(from * (to / from) ** eased, clientX, clientY);
      if (t < 1) zoomAnimation = requestAnimationFrame(step);
    };
    zoomAnimation = requestAnimationFrame(step);
  }

  function setZoom(zoom) {
    if (zoom !== "fit-width" && zoom !== "fit-page" && pageSlots.length) {
      animateZoom(Number(zoom));
      return;
    }
    cancelAnimationFrame(zoomAnimation);
    state.zoom = String(zoom);
    syncZoomSelect();
    persist();
    drawPages();
  }
  zoomSelect.onchange = () => setZoom(zoomSelect.value);
  $("zoom-in").onclick = () => setZoom(zoomSteps.find((z) => z > effectiveZoom() * 1.01) ?? zoomSteps.at(-1));
  $("zoom-out").onclick = () => setZoom([...zoomSteps].reverse().find((z) => z < effectiveZoom() / 1.01) ?? zoomSteps[0]);

  {
    // Ctrl + wheel is what a trackpad pinch sends (and a mouse wheel with Ctrl held)
    $("pdf-viewer").addEventListener(
      "wheel",
      (event) => {
        if (!(event.ctrlKey || event.metaKey) || !pageSlots.length) return;
        event.preventDefault();
        cancelAnimationFrame(zoomAnimation);
        const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
        applyZoom(effectiveZoom() * Math.exp(-Math.max(-40, Math.min(40, delta)) * 0.01), event.clientX, event.clientY);
      },
      { passive: false }
    );
    // A pinch with two fingers. The browser pans natively (the compositor does that, at the full rate of
    // the display, whatever the page's own code can keep up with: Safari limits that to 60 a second), and
    // the page only scales. While it lasts nothing is laid out: the box that holds the pages is scaled
    // around the point that was between the fingers at the start (which the native pan carries along with
    // the fingers), by the compositor. When the fingers lift, the pages are laid out at the new zoom once,
    // that point of the document is put where the fingers ended, and the tiles are painted sharp.
    const viewerElement = $("pdf-viewer");
    viewerElement.style.touchAction = "pan-x pan-y"; // the browser's own pinch zooms the page: not that
    const middle = (touches) => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
      spread: Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY) || 1,
    });
    let pinch = null;
    viewerElement.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length !== 2 || pinch || !pageSlots.length || !pagesBox) return;
        cancelAnimationFrame(zoomAnimation);
        clearTimeout(zoomTimer);
        const now = middle(event.touches);
        const box = pagesBox.getBoundingClientRect();
        pinch = {
          startX: now.x,
          startY: now.y,
          x: now.x,
          y: now.y,
          spread: now.spread,
          factor: 1,
          zoom: effectiveZoom(),
          anchor: pageAnchor(now.x, now.y),
          panned: false, // the browser scrolled while the fingers were down
        };
        zooming = true;
        pagesBox.style.transformOrigin = `${now.x - box.left}px ${now.y - box.top}px`;
        pagesBox.style.willChange = "transform";
      },
      { passive: true }
    );
    viewerElement.addEventListener(
      "touchmove",
      (event) => {
        if (!pinch || event.touches.length < 2) return;
        const now = middle(event.touches);
        pinch.x = now.x;
        pinch.y = now.y;
        pinch.factor = Math.min(ZOOM_MAX / pinch.zoom, Math.max(ZOOM_MIN / pinch.zoom, now.spread / pinch.spread));
        // If the browser does not pan with two fingers (no scroll came although the fingers' middle moved),
        // the page moves the pages with them.
        const moved = Math.hypot(now.x - pinch.startX, now.y - pinch.startY);
        const [dx, dy] = !pinch.panned && moved > 16 ? [now.x - pinch.startX, now.y - pinch.startY] : [0, 0];
        // written straight from the event, not from an animation frame: the browser takes the latest
        // value for each frame that it draws
        pagesBox.style.transform = `translate(${dx}px, ${dy}px) scale(${pinch.factor})`;
      },
      { passive: true }
    );
    const endPinch = (event) => {
      if (!pinch || event.touches.length >= 2) return;
      const done = pinch;
      pinch = null;
      pagesBox.style.transform = "";
      pagesBox.style.transformOrigin = "";
      pagesBox.style.willChange = "";
      state.zoom = String(clampZoom(done.zoom * done.factor));
      syncZoomSelect();
      persist();
      layoutPages();
      if (done.anchor) restoreAnchor({ ...done.anchor, clientX: done.x, clientY: done.y });
      zooming = false;
      zoomGesture = null;
      requestAnimationFrame(() => paintPages());
    };
    viewerElement.addEventListener("touchend", endPinch);
    viewerElement.addEventListener("touchcancel", endPinch);
    viewerElement.addEventListener("scroll", () => {
      if (pinch) pinch.panned = true;
    });
  }

  // Safari can still zoom the page by a pinch that no CSS or `<meta>` stops (it reports it as gesture
  // events, and as a `scale` on touch moves): they are stopped here, in every mode.
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, (event) => event.preventDefault());
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.scale && event.scale !== 1 && event.cancelable) event.preventDefault();
    },
    { passive: false }
  );

  if (new URLSearchParams(location.search).has("latency")) latency = HeliumLatency.start($("editor-host"));

  // ---------- layout ----------

  const workspace = $("workspace");
  // A narrow screen has no room for both panes: the layout "split" shows the editor there, and on a first visit
  // the page that the example makes, which says more than its source.
  const shownLayout = (layout) => (narrow.matches && layout === "split" ? (firstVisit ? "pdf" : "editor") : layout);

  function setLayout(layout) {
    const before = workspace.dataset.layout;
    const shown = shownLayout(layout);
    // When one pane takes the place of the other, the new one opens at the place the old one was at
    // (the editor and the preview are not on the screen together to scroll along with each other).
    let handoff = null;
    if (state.scrollSync && narrow.matches && sourceView === "markdown" && before !== shown) {
      if (before === "editor" && shown === "pdf") handoff = { to: "pdf", line: editorTopLine(editor.getScrollInfo()) };
      if (before === "pdf" && shown === "editor") handoff = { to: "editor", line: lineAtPreviewY($("pdf-viewer").scrollTop) };
    }
    state.layout = layout;
    workspace.dataset.layout = shown;
    for (const b of document.querySelectorAll("[data-layout]")) {
      if (b.tagName === "BUTTON") b.classList.toggle("active", b.dataset.layout === shown);
    }
    persist();
    editor.refresh();
    drawPages();
    if (handoff?.line != null) {
      if (handoff.to === "pdf") {
        syncPreview(handoff.line);
      } else {
        const whole = Math.min(Math.floor(handoff.line), editor.lastLine());
        const top = editor.heightAtLine(whole, "local");
        const height = editor.heightAtLine(whole + 1, "local") - top;
        editor.scrollTo(null, top + (handoff.line - whole) * height);
      }
    }
  }
  for (const b of document.querySelectorAll(".layout-switch button")) b.onclick = () => setLayout(b.dataset.layout);
  setLayout(state.layout);

  narrow.addEventListener("change", () => {
    workspace.classList.remove("drawer-open");
    editor.setOption("lineNumbers", !narrow.matches);
    setLayout(state.layout);
  });

  $("toggle-sidebar").onclick = () => {
    if (narrow.matches) {
      workspace.classList.toggle("drawer-open");
      return;
    }
    state.showSidebar = !state.showSidebar;
    workspace.classList.toggle("hide-sidebar", !state.showSidebar);
    persist();
    editor.refresh();
    drawPages();
  };
  $("drawer-backdrop").onclick = () => workspace.classList.remove("drawer-open");
  workspace.classList.toggle("hide-sidebar", !state.showSidebar);

  const editorPane = $("editor-pane");
  if (state.editorWidth) editorPane.style.flexBasis = `${state.editorWidth}px`;
  const splitter = $("splitter");
  splitter.addEventListener("pointerdown", (e) => {
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("dragging");
    const startX = e.clientX;
    const startWidth = editorPane.getBoundingClientRect().width;
    const move = (ev) => {
      const max = workspace.clientWidth - 240;
      const width = Math.min(max, Math.max(240, startWidth + ev.clientX - startX));
      editorPane.style.flexBasis = `${width}px`;
      state.editorWidth = width;
    };
    const up = () => {
      splitter.classList.remove("dragging");
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      persist();
      editor.refresh();
      drawPages();
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
  });

  let resizeTimer;
  new ResizeObserver(() => {
    if (!state.zoom.startsWith("fit")) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(drawPages, 150);
  }).observe($("pdf-viewer"));

  // ---------- start ----------

  // written by scripts/fetch-umbruch.sh next to the renderer; without it nothing is shown
  fetch("./umbruch/version.json")
    .then((response) => (response.ok ? response.json() : null))
    .then((info) => {
      if (!info) return;
      for (const link of [$("umbruch-version"), $("about-version")]) {
        link.textContent = `umbruch ${info.label}`;
        link.href = info.url;
        link.hidden = false;
      }
    })
    .catch(() => {});

  buildStylePanel();
  setSideTab(state.sideTab);
  updateOutline();
  showFrontMatter();
  compile();
  if (GITHUB_CLIENT_ID) {
    import("./github-storage.js").then(({ mountGitHubStorage }) => {
      githubStorage = mountGitHubStorage({
        clientId: GITHUB_CLIENT_ID,
        snapshot: () => ({ ...HeliumWorkspace.files(state), assetEntries: state.assetEntries }),
        readAssets: (entries) => assetStorage.get(entries),
        onSave: saveEditor,
        getProject: () => state.githubProject,
        setProject(project) {
          state.githubProject = project;
          if (sourceView === "markdown") $("source-hint").textContent = project ? "Ctrl/⌘ + S to save" : "";
          save();
        },
        async replaceDocument(files, name, assets) {
          await assetReady;
          const next = HeliumWorkspace.adopt({ name, source: "", markdownPreprocessing: true, completeHtml: false, customCss: "", ...HeliumWorkspace.parse(files) }, library.files);
          const nextAssets = next.assets && !assets.length ? next.assets : assets;
          const untouched = !state.githubProject && state.name === "Untitled Document" &&
            state.source === library.examples.default.source && state.customCss.trim() === library.examples.default.customCss.trim() && !state.assetEntries?.length;
          if ((state.assetEntries?.length ?? 0) === workspaceAssets.size &&
              HeliumWorkspace.serialize(next, nextAssets) === HeliumWorkspace.serialize(state, [...workspaceAssets.values()])) return true;
          if (!untouched && !confirm("Open the GitHub project and replace the current editor contents?")) return false;
          await setWorkspaceFiles(await prepareFiles(nextAssets), true);
          applyWorkspace(next);
          compile();
          return true;
        },
      });
      if (state.githubProject && sourceView === "markdown") $("source-hint").textContent = "Ctrl/⌘ + S to save";
    });
  }
})();
