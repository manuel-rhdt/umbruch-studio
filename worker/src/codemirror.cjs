// CodeMirror for the colours of code blocks, without its editor (see [alias] in wrangler.toml): the build for Node
// replaces the editor with functions of Node that a Worker does not have.
require("codemirror/addon/runmode/runmode-standalone.js"); // sets the global
module.exports = globalThis.CodeMirror;
