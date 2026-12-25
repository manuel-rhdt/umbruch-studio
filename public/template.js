// The language of template.html, the HTML of a template: a subset of Pandoc's (doctemplates).
//
//   $name$  ${name}  $author.name$    a variable, or a field of one; the value is inserted as it is (the
//                                     variables are prepared as HTML, see markdown.js: templateVariables)
//   $$                                a dollar sign
//   $-- text                          a comment, to the end of the line
//   $if(x)$ ... $elseif(y)$ ... $else$ ... $endif$
//                                     x is true unless it is missing, false, empty text or an empty list
//   $for(x)$ ... $sep$ ... $endfor$   once for each item of a list (once for a single value, or a map), with
//                                     the separator between items; inside, `x` and `it` are the item
//
// A control directive (`if`, `elseif`, `else`, `endif`, `for`, `endfor`, a comment) alone on its line takes the
// line with it, so that a template can be laid out as it reads. Not implemented: pipes (`$x/uppercase$`),
// partials (`$name()$`). A `$` that is not a directive is an error;
// write `$$`.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumTemplate = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PATH = "[A-Za-z][\\w-]*(?:\\.[A-Za-z][\\w-]*)*";
  const CONTROL_CALL = new RegExp(`^(if|elseif|for)\\((${PATH})\\)$`);
  const VARIABLE = new RegExp(`^${PATH}$`);
  const CONTROL = new Set(["if", "elseif", "else", "endif", "for", "endfor"]);

  class TemplateError extends Error {
    constructor(name, line, message) {
      super(`${name ? `${name}, ` : ""}line ${line}: ${message}`);
      this.name = "TemplateError";
    }
  }

  // text -> nodes: { text }, { variable }, { if: [{ test, body }], else }, { for, body, sep }
  function parse(text, name) {
    const lineAt = (offset) => text.slice(0, offset).split("\n").length;
    const root = { body: [] };
    const stack = [{ kind: "root", node: root, body: root.body }];
    const top = () => stack[stack.length - 1];
    let pending = "";
    const flush = () => {
      if (pending) top().body.push({ text: pending });
      pending = "";
    };
    let at = 0;
    while (at < text.length) {
      const dollar = text.indexOf("$", at);
      if (dollar < 0) {
        pending += text.slice(at);
        break;
      }
      pending += text.slice(at, dollar);
      const here = lineAt(dollar);
      if (text[dollar + 1] === "$") {
        pending += "$";
        at = dollar + 2;
        continue;
      }

      let end;
      let directive;
      let comment = false;
      if (text.startsWith("$--", dollar)) {
        comment = true;
        const newline = text.indexOf("\n", dollar);
        end = newline < 0 ? text.length : newline;
      } else if (text[dollar + 1] === "{") {
        const close = text.indexOf("}", dollar);
        if (close < 0) throw new TemplateError(name, here, "`${` is not closed by `}`");
        directive = text.slice(dollar + 2, close).trim();
        end = close + 1;
      } else {
        const close = text.indexOf("$", dollar + 1);
        const newline = text.indexOf("\n", dollar + 1);
        if (close < 0 || (newline >= 0 && newline < close)) {
          throw new TemplateError(name, here, "a `$` that does not start a directive (write `$$` for a dollar sign)");
        }
        directive = text.slice(dollar + 1, close).trim();
        end = close + 1;
      }

      const word = comment ? "comment" : directive.match(/^\w+/)?.[0];
      // a control directive alone on its line is removed with the line
      if (comment || CONTROL.has(word)) {
        const lineStart = text.lastIndexOf("\n", dollar - 1) + 1;
        const after = text.slice(end).match(/^[ \t]*(\r?\n|$)/);
        if (/^[ \t]*$/.test(text.slice(lineStart, dollar)) && after) {
          pending = pending.slice(0, pending.length - (dollar - lineStart));
          end += after[0].length;
        }
      }
      at = end;
      if (comment) continue;

      let m;
      if ((m = directive.match(CONTROL_CALL)) && m[1] === "if") {
        flush();
        const node = { if: [{ test: m[2], body: [] }], else: null };
        top().body.push(node);
        stack.push({ kind: "if", node, body: node.if[0].body, line: here });
      } else if (m && m[1] === "elseif") {
        flush();
        if (top().kind !== "if" || top().node.else) throw new TemplateError(name, here, "`elseif` without a matching `if`");
        const branch = { test: m[2], body: [] };
        top().node.if.push(branch);
        top().body = branch.body;
      } else if (directive === "else") {
        flush();
        if (top().kind !== "if" || top().node.else) throw new TemplateError(name, here, "`else` without a matching `if`");
        top().node.else = [];
        top().body = top().node.else;
      } else if (directive === "endif") {
        flush();
        if (top().kind !== "if") throw new TemplateError(name, here, "`endif` without a matching `if`");
        stack.pop();
      } else if (m && m[1] === "for") {
        flush();
        const node = { for: m[2], body: [], sep: null };
        top().body.push(node);
        stack.push({ kind: "for", node, body: node.body, line: here });
      } else if (directive === "sep") {
        flush();
        if (top().kind !== "for" || top().node.sep) throw new TemplateError(name, here, "`sep` outside of a `for`");
        top().node.sep = [];
        top().body = top().node.sep;
      } else if (directive === "endfor") {
        flush();
        if (top().kind !== "for") throw new TemplateError(name, here, "`endfor` without a matching `for`");
        stack.pop();
      } else if (VARIABLE.test(directive)) {
        flush();
        top().body.push({ variable: directive });
      } else {
        throw new TemplateError(name, here, `unknown directive \`$${directive}$\``);
      }
    }
    flush();
    if (stack.length > 1) {
      const open = top();
      throw new TemplateError(name, open.line, `\`${open.kind}\` is never closed with \`end${open.kind}\``);
    }
    return root.body;
  }

  const truthy = (value) =>
    value !== undefined && value !== null && value !== false && value !== "" && !(Array.isArray(value) && value.length === 0);

  function show(value) {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) return value.map(show).join("");
    return "";
  }

  function lookup(path, scopes) {
    // inside `$for(from.address)$`, `$from.address$` is the item
    for (let i = scopes.length - 1; i > 0; i--) if (Object.hasOwn(scopes[i], path)) return scopes[i][path];
    const [head, ...rest] = path.split(".");
    let value;
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (Object.hasOwn(scopes[i], head)) {
        value = scopes[i][head];
        break;
      }
    }
    for (const key of rest) {
      if (value && typeof value === "object" && !Array.isArray(value) && Object.hasOwn(value, key)) value = value[key];
      else return undefined;
    }
    return value;
  }

  // `options.name` names the template in errors
  function render(text, variables, options = {}) {
    const run = (nodes, scopes) => {
      let out = "";
      for (const node of nodes) {
        if (node.text !== undefined) out += node.text;
        else if (node.variable !== undefined) out += show(lookup(node.variable, scopes));
        else if (node.if) {
          const branch = node.if.find(({ test }) => truthy(lookup(test, scopes)));
          out += run(branch ? branch.body : node.else ?? [], scopes);
        } else {
          const value = lookup(node.for, scopes);
          const items = Array.isArray(value) ? value : truthy(value) ? [value] : [];
          items.forEach((item, index) => {
            if (index && node.sep) out += run(node.sep, scopes);
            out += run(node.body, [...scopes, { [node.for]: item, it: item }]);
          });
        }
      }
      return out;
    };
    return run(parse(text, options.name ?? ""), [variables]);
  }

  // The variables that a template uses, in its order: [{ name, keys, needs }]. `keys` are the parts it takes of a
  // map (`$author.email$`: "email"), and `needs` the other variables without which it never shows this one
  // (`$if(title)$ ... $date$ ... $endif$`: "title").
  function variables(text, name = "") {
    const found = new Map();
    const use = (path, scopes, within) => {
      let full = path;
      for (let i = scopes.length - 1; i >= 0; i--) {
        const { item, of } = scopes[i];
        const key = [item, "it"].find((own) => path === own || path.startsWith(`${own}.`));
        if (!key) continue;
        full = of + path.slice(key.length);
        break;
      }
      const [top, key] = full.split(".");
      const needs = within.filter((test) => test !== top);
      const entry = found.get(top);
      if (!entry) found.set(top, { name: top, keys: key ? [key] : [], needs });
      else {
        if (key && !entry.keys.includes(key)) entry.keys.push(key);
        entry.needs = entry.needs.filter((test) => needs.includes(test));
      }
      return full;
    };
    const walk = (nodes, scopes, within) => {
      for (const node of nodes) {
        if (node.variable !== undefined) use(node.variable, scopes, within);
        else if (node.if) {
          node.if.forEach(({ test, body }) => {
            const [top] = use(test, scopes, within).split(".");
            walk(body, scopes, [...within, top]);
          });
          walk(node.else ?? [], scopes, within);
        } else if (node.for !== undefined) {
          const of = use(node.for, scopes, within);
          walk([...node.body, ...(node.sep ?? [])], [...scopes, { item: node.for, of }], within);
        }
      }
    };
    walk(parse(text, name), [], []);
    return [...found.values()];
  }

  return { render, parse, variables, TemplateError };
});
