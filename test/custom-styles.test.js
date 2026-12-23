const test = require("node:test");
const assert = require("node:assert/strict");
const Custom = require("../public/custom-styles.js");
const styles = require("../public/styles.js");

const BASE = "/* @settings\nname: Mine\nid: mine\nsettings:\n  - { id: x, title: X, type: class-toggle }\n*/\nbody { margin: 0; }\n";

test("adding a style appends a block that the settings parser understands", () => {
  const { css, id, cls, error } = Custom.add(BASE, "  My Note ");
  assert.equal(error, undefined);
  assert.deepEqual([id, cls], ["style-my-note", "my-note"]);
  assert.ok(css.startsWith(BASE.trimEnd()), "what was there is untouched");
  const { sections, errors } = styles.parseTemplate(css);
  assert.deepEqual(errors, []);
  assert.deepEqual(sections.map((s) => [s.name, s.custom]), [["Mine", false], ["My Note", true]]);
  assert.deepEqual(sections[1].settings, [], "no property yet");
  assert.deepEqual(Custom.list(css).map(({ id, name, cls, keys }) => ({ id, name, cls, keys })), [{ id: "style-my-note", name: "My Note", cls: "my-note", keys: [] }]);
});

test("the properties of a style are the settings and the rule", () => {
  let css = Custom.add(BASE, "Note").css;
  css = Custom.setKeys(css, "style-note", ["color", "size", "nonsense"]);
  assert.deepEqual(Custom.list(css)[0].keys, ["size", "color"], "in the order of the group, unknown keys dropped");
  const { sections } = styles.parseTemplate(css);
  const note = sections.find((s) => s.id === "style-note");
  assert.deepEqual(note.settings.map((s) => [s.id, s.format]), [["style-note-size", "em"], ["style-note-color", undefined]]);
  const built = styles.build(css, { "style-note-size": 0.9, "style-note-color": "#336699" }).css;
  assert.match(built, /\/\* Note \*\/\n\.note \{\n  font-size: 0\.9em;\n  color: #336699;\n\}/);
  assert.ok(!styles.build(css, {}).css.includes(".note {"), "a style without values writes no rule");
});

test("names become unique classes, and cannot break out of the comment", () => {
  let css = Custom.add(BASE, "Note").css;
  css = Custom.add(css, "Note").css;
  css = Custom.add(css, "1st / ünïcode */ body { color: red }").css;
  const list = Custom.list(css);
  assert.deepEqual(list.map((s) => s.cls), ["note", "note-style", "s1st-unicode-body-color-red"]);
  assert.ok(!list[2].name.includes("*/"));
  const { sections, errors } = styles.parseTemplate(css);
  assert.deepEqual(errors, []);
  assert.equal(sections.filter((s) => s.custom).length, 3);
  assert.match(Custom.add(BASE, "   ").error, /name/);
});

test("rename and remove touch only their own block", () => {
  let css = Custom.add(Custom.add(BASE, "A").css, "B").css;
  const renamed = Custom.rename(css, "style-a", 'Alpha "one"');
  assert.deepEqual(Custom.list(renamed).map((s) => [s.id, s.name, s.cls]), [["style-a", 'Alpha "one"', "a"], ["style-b", "B", "b"]]);
  assert.equal(Custom.rename(css, "style-a", "  "), css);
  const removed = Custom.remove(renamed, "style-a");
  assert.deepEqual(Custom.list(removed).map((s) => s.id), ["style-b"]);
  assert.ok(removed.startsWith(BASE.trimEnd()));
  assert.equal(Custom.remove(Custom.remove(removed, "style-b"), "style-b"), BASE.trimEnd() + "\n");
  assert.equal(Custom.setKeys(css, "missing", ["size"]), css);
});

test("blocks that are not marked custom are never rewritten", () => {
  const hand = "/* @settings\nname: Hand\nid: hand\nuse: text-style\nselector: .hand\nonly: [size]\n# a comment\n*/\n";
  const css = Custom.add(hand + BASE, "New").css;
  assert.ok(css.startsWith(hand + BASE.trimEnd()));
  assert.deepEqual(Custom.list(hand), []);
  assert.equal(Custom.setKeys(hand, "hand", []), hand);
});

test("a class that the style sheet already uses is not taken for a new style", () => {
  const css = ":where(.note) { color: red; }\n.tip-style p { color: blue; }\n";
  const first = Custom.add(css, "Note");
  assert.equal(first.cls, "note-style");
  assert.equal(Custom.add(first.css, "Note").cls, "note-style-2");
  assert.equal(Custom.add(css, "Tip").cls, "tip", ".tip-style does not make .tip taken");
  assert.equal(Custom.add(css, "Tip Style").cls, "tip-style-style");
});

test("styles in the custom CSS are applied, and rules written by hand win over them", () => {
  let css = Custom.add("@page { margin: var(--gap); }\n.note { color: blue; }", "Quote", ".quote { color: red; }").css;
  assert.equal(Custom.list(css)[0].cls, "quote-style", "a class of the template is taken");
  css = Custom.setKeys(css, "style-quote-style", ["size"]);
  const template = "/* @settings\nname: P\nid: p\nsettings:\n  - { id: gap, title: Gap, type: variable-number, default: 7, format: mm }\n*/\np { margin: 0; }";
  const { css: built } = styles.documentParts("", template, { "style-quote-style-size": 0.9 }, "t", "en", "x.css", "", css);
  assert.match(built, /@page \{ margin: 7mm; \}/, "the options of the template are filled into @page");
  assert.ok(built.indexOf("p { margin: 0; }") < built.indexOf(".quote-style {\n  font-size: 0.9em;"));
  assert.ok(built.indexOf(".quote-style {") < built.indexOf(".note { color: blue; }"));
  assert.doesNotMatch(built, /@settings/);
});

test("a setting that the custom CSS declares puts its class on the body", () => {
  const { html } = styles.documentParts("", "", {}, "t", "en", undefined, "", "/* @settings\nname: M\nid: m\nsettings:\n  - { id: wide, title: W, type: class-toggle, default: true }\n*/\n");
  assert.match(html, /<body class="wide">/);
});

test("styles from an older document move from the template to the custom CSS", () => {
  const old = Custom.setKeys(Custom.add(Custom.add(BASE, "A").css, "B").css, "style-b", ["size"]);
  const { template, customCss } = Custom.separate(old, "p { color: red }", [BASE]);
  assert.equal(template, BASE);
  assert.deepEqual(Custom.list(customCss).map(({ cls, keys }) => [cls, keys]), [["a", []], ["b", ["size"]]]);
  assert.ok(customCss.endsWith("p { color: red }"));
  assert.deepEqual(Custom.separate(BASE, "x", [BASE]), { template: BASE, customCss: "x" });
});
