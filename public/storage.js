// Persistence in localStorage. The document and the view preferences have a key each, so that changing
// the zoom or the layout never writes text. Every write of the document carries a revision and the id of
// the tab: a tab whose copy is older than the stored one is refused instead of overwriting it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumStorage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DOC_KEY = "helium-studio:document";
  const PREFS_KEY = "helium-studio:prefs";
  const LEGACY_KEY = "helium-studio:markdown"; // document and preferences together; only read

  const DOC_FIELDS = ["name", "source", "markdownPreprocessing", "completeHtml", "customCss", "githubProject", "assetEntries"];
  const OLD_FIELDS = ["templateHtml", "template", "templateId", "styleValues"]; // only read, see `adopt` in workspace.js
  const pick = (object, keys) => Object.fromEntries(keys.filter((k) => k in object).map((k) => [k, object[k]]));

  // `getStorage` may throw (storage disabled), as may every access
  function create(getStorage, tabId) {
    let revision = 0; // of the copy this tab has
    let written = null; // the document as last read or written, to skip writes that change nothing

    function read(key) {
      try {
        const value = JSON.parse(getStorage().getItem(key));
        return value && typeof value === "object" ? value : null;
      } catch {
        return null;
      }
    }

    function load() {
      const stored = read(DOC_KEY);
      const legacy = read(LEGACY_KEY) || {};
      revision = stored?.rev ?? 0;
      const doc = stored?.doc ?? pick(legacy, [...DOC_FIELDS, ...OLD_FIELDS]);
      const prefs = read(PREFS_KEY) ?? Object.fromEntries(Object.entries(legacy).filter(([k]) => ![...DOC_FIELDS, ...OLD_FIELDS].includes(k)));
      return { doc, prefs };
    }

    // the document the tab starts with: nothing is written until it differs from this
    function adopt(doc) {
      written = JSON.stringify(pick(doc, DOC_FIELDS));
    }

    const isDirty = (doc) => JSON.stringify(pick(doc, DOC_FIELDS)) !== written;

    function isBehind() {
      const stored = read(DOC_KEY);
      return Boolean(stored) && stored.rev !== revision && stored.tab !== tabId;
    }

    // { ok: true } or { ok: false, reason: "conflict" | "unavailable" }
    function saveDoc(doc, { force = false } = {}) {
      if (!force && !isDirty(doc)) return { ok: true };
      if (!force && isBehind()) return { ok: false, reason: "conflict" };
      const next = Math.max(revision, read(DOC_KEY)?.rev ?? 0) + 1;
      const copy = pick(doc, DOC_FIELDS);
      try {
        getStorage().setItem(DOC_KEY, JSON.stringify({ rev: next, tab: tabId, doc: copy }));
      } catch {
        return { ok: false, reason: "unavailable" };
      }
      revision = next;
      written = JSON.stringify(copy);
      return { ok: true };
    }

    function savePrefs(state) {
      const prefs = Object.fromEntries(Object.entries(state).filter(([k]) => !DOC_FIELDS.includes(k)));
      try {
        getStorage().setItem(PREFS_KEY, JSON.stringify(prefs));
        return true;
      } catch {
        return false;
      }
    }

    return { load, adopt, isDirty, isBehind, saveDoc, savePrefs };
  }

  return { create, DOC_KEY, PREFS_KEY, LEGACY_KEY, DOC_FIELDS };
});
