// What is wrong with a document: { code, severity, message, resource?, retryable? }.
//
// An "error" is something that the document names or has and that is missing in the PDF. With one the API returns no
// PDF, unless the client asks for it. Everything else is a "warning".
//
//   file_missing        a file that was not sent with the document
//   fetch_failed        a file of the web that could not be loaded; `retryable` if another try can help
//   fetch_refused       an address that is never asked, such as http: or a private host
//   network_off         an address in a document that must not need the web
//   limit_exceeded      too many or too large files
//   invalid_resource    a file that is not what it has to be, or is damaged
//   missing_character   a character that no font has
//   not_supported       content that umbruch cannot show, such as what a script would write
//   content_cut_off     content that did not fit on its page
//   document_error      an unknown citation or cross-reference, a formula or front matter that cannot be read
//   not_rendered        any other error of umbruch
// and the warnings unused_file, dead_link, unknown_field, unsupported_css and render_warning.

export class LoadError extends Error {
  constructor(code, message, retryable = false) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

const clip = (text, length = 300) => (text.length > length ? `${text.slice(0, length)}...` : text);

export function problem(code, message, { severity = "error", resource, retryable } = {}) {
  return { code, severity, message, ...(resource !== undefined && { resource: clip(resource) }), ...(retryable && { retryable }) };
}

// Each once: the pipeline, `embed` and umbruch can all miss the same file.
export function unique(problems) {
  const seen = new Set();
  return problems.filter(({ code, message, resource }) => {
    const key = `${code} ${resource === undefined ? message : resource.replace(/^\.\//, "")}`;
    return !seen.has(key) && seen.add(key);
  });
}

// The warnings of umbruch that mean that something is not in the PDF. (What it logs as an error always does.)
// test/pdf-engine.test.js checks them with the engine that is deployed.
const MISSING = [
  [/no image is shown|` of an <\w+> is not shown|^cannot draw an <svg>|^SVG: cannot load an embedded image|^Failed to load nested SVG|external image files need/, "not_supported"],
  [/foreignObject .*(?:Skipped|could not be laid out)/, "not_supported"],
  [/^ignoring the rule `@import/, "not_supported"],
  [/^ignoring the declaration `(?:background|content|list-style|border-image)[\w-]*\s*:.*(?:url|image-set)\(/, "not_supported"],
  [/^A background image is repeated .* not painted|^cannot embed an image|not in the paint order|^cannot shape with/, "not_rendered"],
  [/are cut off/, "content_cut_off"],
  [/^No fonts with a /, "missing_character"],
];

// The problems in the log of umbruch.
//   originals   a Map from the data: URIs that `embed` made to what the document has there
//   failed      a Set of the references that `embed` has already reported
export function engineProblems(log, { originals = new Map(), failed = new Set() } = {}) {
  const problems = [];
  const reported = new Set(); // the families of fonts of which a file was already reported
  const reasons = new Map(); // family -> why its last file cannot be used
  for (const [, level, target, text] of log.matchAll(/^(?:\[(\w+) ([^\]\n]*)\] |warning: )([^]*?)(?=\n(?:\[\w+ [^\]\n]*\] |warning: )|$(?![^]))/gm)) {
    let resource;
    const message = text.replace(/`(data:[^`]*)`/g, (_, uri) => `\`${originals.get(uri) ?? clip(uri, 60)}\``).replace(/\s+/g, " ").trim();
    // (what the message names first, if that is a file)
    const named = /^(?:@font-face "[^"]*": |SVG: |ignoring the style sheet |cannot |the content )[^`]*`([^`]*)`/.exec(message) ?? /^ignoring the rule `@import (?:url\()?["']?([^`"')]+)/.exec(message);
    if (named?.[1]) resource = named[1];

    const [, family, rest] = /^@font-face "([^"]*)": (.*)/.exec(message) ?? [];
    if (family !== undefined && !/none of the sources/.test(rest)) { // one of its files: the next one may do
      if (failed.has(resource)) reported.add(family);
      else reasons.set(family, { rest, resource });
      continue;
    }
    if (family !== undefined) {
      const reason = reasons.get(family);
      if (!reported.has(family)) problems.push(problem("invalid_resource", `the font "${family}" cannot be used${reason ? `: ${reason.rest}` : ""}`, { resource: reason?.resource }));
      continue;
    }
    if (resource !== undefined && failed.has(resource)) continue;
    // (a `<link>` is in the document by now, so this is an `@import`, for which umbruch would need the file itself)
    if (message.startsWith("ignoring the style sheet ") && level === "ERROR") {
      problems.push(problem("not_supported", `${resource}: an \`@import\` in HTML is not loaded, use <link rel="stylesheet">`, { resource }));
      continue;
    }

    if (level === undefined) {
      const characters = [...message.matchAll(/(U\+[\dA-F]+ '.*?') \(/g)].map((match) => match[1]);
      problems.push(problem("missing_character", `no font has a glyph for ${characters.join(", ") || clip(message)}: send a font that has it, with @font-face`));
      continue;
    }
    const known = MISSING.find(([pattern]) => pattern.test(message))?.[1];
    if (level === "ERROR") problems.push(problem(/cannot load|style sheet/.test(message) ? "invalid_resource" : known ?? "not_rendered", message, { resource }));
    else if (known) problems.push(problem(known, message, { resource }));
    else problems.push(problem(target.includes("::style") ? "unsupported_css" : "render_warning", message, { severity: "warning" }));
  }
  return problems;
}
