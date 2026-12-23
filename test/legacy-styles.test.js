const test = require("node:test");
const assert = require("node:assert/strict");
const { convert } = require("../public/legacy-styles.js");

const BASE = "/* @settings\nname: Mine\nid: mine\nsettings:\n  - { id: x, title: X, type: class-toggle }\n*/\nbody { margin: 0; }\n";
const style = (cls, only) => `/* @settings\nname: "The ${cls}"\nid: style-${cls}\ncustom: true\nuse: text-style\nselector: ".${cls}"\nunits: { size: em, space-before: em, space-after: em }\nonly: ${JSON.stringify(only)}\n*/\n`;

test("styles made in the sidebar become rules of the custom CSS", () => {
  const values = { x: true, "style-note-size": 0.9, "style-note-color": "#336699", "style-tip-size": 2 };
  const old = { template: `${BASE.trimEnd()}\n\n${style("note", ["size", "color"])}\n${style("empty", [])}`, customCss: `${style("tip", ["size"])}\n.note { color: red }`, styleValues: values };
  const now = convert(old, ["other", BASE]);
  assert.equal(now.template, BASE);
  assert.equal(now.customCss, "/* The note */\n.note {\n  font-size: 0.9em;\n  color: #336699;\n}\n\n/* The tip */\n.tip {\n  font-size: 2em;\n}\n\n.note { color: red }\n");
  assert.deepEqual(now.styleValues, { x: true });
  assert.deepEqual(convert(now, [BASE]), now, "once is enough");
});

test("a style sheet without such styles is left exactly as it is", () => {
  const hand = `${BASE}/* @settings\nname: Hand\nid: hand\nuse: text-style\nselector: .hand\nonly: [size]\n*/\n\n\np {}\n\n`;
  const doc = { template: hand, customCss: " p {}\n\n", styleValues: { "hand-size": 9 } };
  assert.deepEqual(convert(doc, []), doc);
});
