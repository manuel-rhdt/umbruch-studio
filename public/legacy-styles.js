// Older versions could make styles (CSS classes) in the sidebar. They were kept in the style sheet as blocks marked
// `custom: true`, with the values of their properties among the style values:
//
//   /* @settings
//   name: "Note"
//   id: style-note
//   custom: true
//   use: text-style
//   selector: ".note"
//   only: ["size", "color"]
//   */
//
// This turns them into ordinary rules of the custom CSS, where they are edited by hand like any other.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("js-yaml"), require("./styles.js"));
  else root.HeliumLegacyStyles = factory(root.jsyaml, root.HeliumStyles);
})(typeof self !== "undefined" ? self : this, function (yaml, styles) {
  "use strict";

  // splits a style sheet into the blocks of such styles and the rest: { blocks, ids, rest }
  function split(css) {
    const blocks = [];
    const ids = [];
    const rest = String(css).replace(/\n*\/\*\s*@settings\b([\s\S]*?)\*\/\n*/g, (block, text) => {
      let data;
      try {
        data = yaml.load(text);
      } catch {
        return block;
      }
      if (data?.custom !== true || typeof data.id !== "string") return block;
      blocks.push(block.trim());
      ids.push(data.id);
      return "\n\n";
    });
    return { blocks, ids, rest };
  }

  // { template, customCss, styleValues } without such styles. `known` are the built-in templates: if the rest of
  // the template is one of them, the result is exactly that one. Rules written by hand come later, so they win.
  function convert({ template, customCss = "", styleValues = {} }, known = []) {
    const inTemplate = split(template);
    const inCustom = split(customCss);
    const blocks = [...inTemplate.blocks, ...inCustom.blocks];
    if (!blocks.length) return { template, customCss, styleValues };
    const rules = styles.build(blocks.join("\n"), styleValues).css.split("\n/* the values of the settings */")[0].trim();
    const own = [...inTemplate.ids, ...inCustom.ids];
    return {
      template: !inTemplate.blocks.length ? template
        : known.find((css) => css.trim() === inTemplate.rest.trim()) ?? `${inTemplate.rest.trim()}\n`,
      customCss: [rules, inCustom.rest.trim()].filter(Boolean).map((css) => `${css}\n`).join("\n"),
      styleValues: Object.fromEntries(Object.entries(styleValues).filter(([id]) => !own.some((style) => id.startsWith(`${style}-`)))),
    };
  }

  return { convert };
});
