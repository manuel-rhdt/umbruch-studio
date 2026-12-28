const test = require("node:test");
const assert = require("node:assert/strict");
const codeMirror = require("codemirror/addon/runmode/runmode.node.js");

for (const mode of ["xml", "javascript", "css", "htmlmixed", "markdown", "yaml", "clike", "php"]) {
  require(`codemirror/mode/${mode}/${mode}.js`);
}
require("codemirror/addon/mode/overlay.js");
require("../public/editor-markdown.js")(codeMirror);

function tokens(source) {
  const result = [];
  codeMirror.runMode(source, "helium-markdown", (text, style, line) => {
    if (line !== undefined) result.push({ text, styles: style?.split(" ") ?? [], line });
  });
  return result;
}

test("closing a Markdown code fence with a trailing tab restores heading and emphasis styles", () => {
  const fence = "```";
  const source = ["# Headers", "", fence, "# Example heading", fence + "\t", "", "## Actual heading", "", "**Strong**"].join("\n");
  const result = tokens(source);
  assert.ok(result.some(({ text, styles }) => text.includes("Example heading") && styles.includes("comment")));
  const heading = result.filter(({ line }) => line === 6);
  assert.equal(heading.map(({ text }) => text).join(""), "## Actual heading");
  assert.ok(heading.every(({ styles }) => styles.includes("header-2")));
  assert.ok(result.some(({ text, styles }) => text.includes("Strong") && styles.includes("strong")));
  assert.equal(result.filter(({ line }) => line === 4).map(({ text }) => text).join(""), fence + "\t");
});

test("the editor uses C#, PHP, and JavaScript modes in tagged Markdown fences", () => {
  const fence = "```";
  const source = [
    fence + "c#", "namespace Example;", fence + " \t",
    fence + "php", "require_once 'sample.php';", fence,
    fence + "js", "const value = 2;", fence,
  ].join("\n");
  const result = tokens(source);
  for (const keyword of ["namespace", "require_once", "const"]) {
    assert.ok(result.some(({ text, styles }) => text === keyword && styles.includes("keyword")), keyword);
  }
});

test("Markdown strikethrough is highlighted outside code fences", () => {
  assert.ok(tokens("~~Dismissed~~").some(({ text, styles }) => text.includes("Dismissed") && styles.includes("strikethrough")));
});

test("front matter and math are highlighted without treating code as math", () => {
  const source = ["---", "title: Example", "---", "", "Inline $x^2$ and \\$5.", "",
    "$$", "\\int_0^1 x dx", "$$", "", "`$x$`", "", "```js", "const price = '$10$';", "```", "", "## After"].join("\n");
  const result = tokens(source);
  assert.ok(result.some(({ text, styles, line }) => line === 1 && text.includes("title") && styles.includes("atom")));
  assert.ok(result.some(({ text, styles, line }) => line === 4 && text.includes("$x^2$") && styles.includes("math")));
  assert.ok(result.some(({ styles, line }) => line === 7 && styles.includes("math")));
  assert.ok(!result.some(({ styles, line }) => [10, 13].includes(line) && styles.includes("math")));
  assert.ok(result.some(({ styles, line }) => line === 16 && styles.includes("header-2")));
});

test("the touch editor colours the lines as CodeMirror does, one by one", () => {
  const { highlighter } = require("../public/plain-editor.js");
  const fence = "`".repeat(3);
  const lines = ["---", "title: A & B", "---", "", "Setext", "===", "", "# One <b>*x*</b>", "", "Some **bold** $x^2 < 1$ and [a](b)", "",
    fence + "python", "def f(): return 1", fence, "", "$$", "\\frac{1}{2}", "$$", "- item `code`", "\ttab"];
  const colours = highlighter(codeMirror, "helium-markdown");
  let state = colours.startState();
  const result = [];
  const read = (html) => [...html.matchAll(/<span class="([^"]*)">([^<]*)<\/span>|([^<]+)/g)].map((m) => [m[2] ?? m[3], m[1] ?? ""]);
  for (let i = 0; i < lines.length; i++) {
    state = colours.copyState(state); // as the editor keeps the state of every line
    const html = colours.line(lines, i, state);
    result.push(read(html));
    assert.equal(html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), lines[i]);
  }
  const classes = (line) => result[line].map(([, style]) => style).join(" ");
  assert.match(classes(0), /cm-meta/);
  assert.match(classes(1), /cm-/);
  assert.match(classes(4), /cm-header/, "a heading by the line under it");
  assert.match(classes(7), /cm-header/);
  assert.match(classes(9), /cm-strong.*cm-math.*cm-(link|url)/);
  assert.match(classes(12), /cm-comment/, "code in a fence");
  assert.match(classes(16), /cm-math/, "a formula over several lines");
});
