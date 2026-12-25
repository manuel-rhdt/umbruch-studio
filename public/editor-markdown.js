(function (root, register) {
  if (typeof module === "object" && module.exports) module.exports = register;
  else if (root.CodeMirror) register(root.CodeMirror);
})(typeof self !== "undefined" ? self : this, function (CodeMirror) {
  "use strict";

  CodeMirror.defineMode("helium-markdown", (config) => {
    const markdown = CodeMirror.getMode(config, { name: "markdown", taskLists: true, strikethrough: true });
    const fenceLine = /^[ \t]*(?:>[ \t]*)*(?:`{3,}|~{3,})([ \t]*)$/;

    const base = {
      ...markdown,
      token(stream, state) {
        const original = stream.string;
        const trailing = original.match(fenceLine)?.[1];
        if (!trailing?.includes("\t")) return markdown.token(stream, state);

        // Markdown permits tabs after a closing fence. CodeMirror 5 matches only spaces there.
        // Substitute one space per tab for tokenization, keeping every editor offset and byte of source.
        stream.string = original.slice(0, original.length - trailing.length) + trailing.replace(/\t/g, " ");
        try {
          return markdown.token(stream, state);
        } finally {
          stream.string = original;
        }
      },
    };
    const yaml = CodeMirror.getMode(config, "yaml");
    const overlay = {
      startState: () => ({ firstLine: true, frontMatter: false, yaml: CodeMirror.startState(yaml), fence: null, displayMath: false }),
      copyState: (state) => ({ ...state, yaml: CodeMirror.copyState(yaml, state.yaml) }),
      token(stream, state) {
        if (stream.sol()) {
          if (state.firstLine && stream.string.trim()) {
            state.firstLine = false;
            if (/^---\s*$/.test(stream.string)) {
              state.frontMatter = true;
              stream.skipToEnd();
              return "meta";
            }
          } else if (state.frontMatter && /^(?:---|\.\.\.)\s*$/.test(stream.string)) {
            state.frontMatter = false;
            stream.skipToEnd();
            return "meta";
          }
          if (state.frontMatter) return yaml.token(stream, state.yaml);

          const fence = stream.string.match(/^ {0,3}(`{3,}|~{3,})/);
          if (fence) {
            if (!state.fence) state.fence = fence[1];
            else if (fence[1][0] === state.fence[0] && fence[1].length >= state.fence.length &&
                     /^\s*$/.test(stream.string.slice(fence[0].length))) state.fence = null;
            stream.skipToEnd();
            return null;
          }
        }
        if (state.frontMatter) return yaml.token(stream, state.yaml);
        if (state.fence) { stream.skipToEnd(); return null; }
        if (state.displayMath) {
          if (stream.match("$$")) { state.displayMath = false; return "math"; }
          while (!stream.eol() && !stream.match("$$", false)) stream.next();
          return "math";
        }
        if (stream.match("$$")) { state.displayMath = true; return "math"; }
        if (stream.match(/^\$(?![\s$])(?:\\.|[^$\\])*?\$/)) return "math";
        if (stream.match(/^`+/)) {
          const delimiter = stream.current();
          const end = stream.string.indexOf(delimiter, stream.pos);
          if (end !== -1) stream.pos = end + delimiter.length;
          return null;
        }
        if (stream.match(/^\\./)) return null;
        stream.next();
        stream.eatWhile((ch) => ch !== "$" && ch !== "`" && ch !== "\\");
        return null;
      },
    };
    return CodeMirror.overlayMode(base, overlay);
  }, "markdown", "yaml");
});
