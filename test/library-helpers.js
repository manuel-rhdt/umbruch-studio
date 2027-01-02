// The styles of the Studio for the tests, and documents that use them.
const path = require("node:path");
const library = require("../public/style-library.js").fromFolder(path.join(__dirname, "../public"));
const imports = require("../public/css-imports.js");
const pipeline = require("../public/pipeline.js");
const styles = require("../public/styles.js");

// the text of a style with the files that it imports, as `parseSettings` needs it
const styleCss = (id) => imports.resolve(`@import "${id}.css";`, { builtIn: library.files }).style;
const settingsOf = (id) => styles.parseSettings(styleCss(id)).sections.flatMap((section) => section.settings).filter((setting) => setting.id);

// custom CSS with a style and values of its options, by their id; `own` goes below
const customCss = (id, values = {}, own = "") =>
  settingsOf(id).filter((setting) => Object.hasOwn(values, setting.id))
    .reduce((css, setting) => styles.writeCss(css, setting, values[setting.id]), `@import "${id}.css";\n`) + own;

// what the pipeline makes of a text with a style
const build = (source, css = "", input = {}, options = {}) =>
  pipeline.build({ source, name: "t", customCss: css, ...input }, { styles: library.files, ...options });

// a page with the HTML `body` and a style
const htmlPage = (body, id, values, title = "t", lang = "en", href = undefined) => {
  const { style, own } = imports.resolve(customCss(id, values), { builtIn: library.files });
  return styles.documentParts(body, style, own, title, lang, href);
};

module.exports = { library, styleCss, settingsOf, customCss, build, htmlPage };
