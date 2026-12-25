const test = require("node:test");
const assert = require("node:assert/strict");
const Storage = require("../public/storage.js");

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}
function tab(storage, id) {
  const store = Storage.create(() => storage, id);
  const state = { source: "old", layout: "split", ...store.load().doc };
  store.adopt(state);
  return { store, state };
}

test("a stale tab does not overwrite newer text", () => {
  const storage = memory();
  const a = tab(storage, "a");
  const b = tab(storage, "b");
  a.state.source = "new";
  assert.deepEqual(a.store.saveDoc(a.state), { ok: true });
  // b only changes its layout: nothing of the document is written
  b.state.layout = "pdf";
  b.store.savePrefs(b.state);
  assert.deepEqual(b.store.saveDoc(b.state), { ok: true });
  assert.equal(tab(storage, "c").state.source, "new");
  b.state.source = "typed in the stale tab";
  assert.deepEqual(b.store.saveDoc(b.state), { ok: false, reason: "conflict" });
  assert.equal(tab(storage, "c").state.source, "new");
  assert.deepEqual(b.store.saveDoc(b.state, { force: true }), { ok: true });
  assert.equal(a.store.isBehind(), true);
});

test("a tab keeps saving after its own writes", () => {
  const a = tab(memory(), "a");
  for (const source of ["1", "2", "3"]) {
    a.state.source = source;
    assert.deepEqual(a.store.saveDoc(a.state), { ok: true });
  }
});

test("the old single key is read", () => {
  const storage = memory();
  storage.setItem(Storage.LEGACY_KEY, JSON.stringify({ source: "kept", zoom: "2" }));
  const loaded = Storage.create(() => storage, "a").load();
  assert.deepEqual(loaded, { doc: { source: "kept" }, prefs: { zoom: "2" } });
});

test("storage that cannot be written is reported", () => {
  const a = tab({ getItem: () => null, setItem: () => { throw new Error("quota"); } }, "a");
  a.state.source = "x";
  assert.deepEqual(a.store.saveDoc(a.state), { ok: false, reason: "unavailable" });
  assert.equal(a.store.isDirty(a.state), true);
});
