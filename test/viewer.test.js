const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { create } = require("../public/viewer.js");
const { missingCharacters } = require("../public/log-parse.js");

// a worker that answers with what `answer` returns, or not at all if that is undefined
function fake(answer) {
  const workers = [];
  const startWorker = () => {
    const worker = {
      terminated: false,
      terminate() {
        this.terminated = true;
      },
      postMessage(message) {
        const reply = answer(message);
        if (reply) setImmediate(() => this.onmessage({ data: { id: message.id, ...reply } }));
      },
    };
    workers.push(worker);
    setImmediate(() => worker.onmessage({ data: { ready: true } }));
    return worker;
  };
  return { workers, startWorker };
}

test("viewer: requests go to one worker, and painting needs a document", async () => {
  const { workers, startWorker } = fake(({ method, html, index }) => ({ result: method === "load" ? { pages: html.length } : { index } }));
  const viewer = create({ startWorker });
  await assert.rejects(viewer.paint({ index: 0 }), /no document is loaded/);
  assert.equal(workers.length, 0);
  assert.deepEqual(await viewer.load("abc"), { pages: 3 });
  assert.deepEqual(await Promise.all([viewer.paint({ index: 1 }), viewer.text(2)]), [{ index: 1 }, { index: 2 }]);
  assert.equal(workers.length, 1);
});

test("viewer: start loads the module ahead, and the first document goes to the same worker", async () => {
  const seen = [];
  const { workers, startWorker } = fake(({ method }) => { seen.push(method); return { result: {} }; });
  const viewer = create({ startWorker });
  viewer.start();
  viewer.start();
  assert.equal(viewer.loaded, false);
  await viewer.load("abc");
  assert.deepEqual(seen, ["start", "load"]);
  assert.equal(workers.length, 1);
});

test("viewer: an error keeps the worker and its document, a crash replaces it", async () => {
  const { workers, startWorker } = fake(({ html }) =>
    html === "bad" ? { error: "bad document" } : html === "crash" ? { error: "unreachable", crashed: true } : { result: {} });
  const viewer = create({ startWorker });
  await viewer.load("good");
  await assert.rejects(viewer.load("bad"), /bad document/);
  assert.equal(viewer.loaded, true);
  await assert.rejects(viewer.load("crash"), /unreachable/);
  assert.equal(viewer.loaded, false);
  assert.equal(workers[0].terminated, true);
  await viewer.load("good");
  assert.equal(workers.length, 2);
  assert.equal(viewer.loaded, true);
});

test("viewer: a request that hangs stops the worker, and the ones waiting behind it fail too", async () => {
  const { workers, startWorker } = fake(({ html }) => (html === "good" ? { result: {} } : undefined));
  const viewer = create({ startWorker, timeout: 20 });
  await viewer.load("good");
  const [load, paint] = await Promise.allSettled([viewer.load("hangs"), viewer.paint({})]);
  assert.match(load.reason.message, /took longer than 0.02 s/);
  assert.equal(paint.status, "rejected");
  assert.equal(workers[0].terminated, true);
});

const pkg = path.join(__dirname, "../public/umbruch");
const js = path.join(pkg, "umbruch_wasm.js");
const hasViewer = fs.existsSync(js) && fs.readFileSync(js, "utf8").includes("class CpuViewer");
const skip = hasViewer ? false : "public/umbruch has no CpuViewer (run scripts/build-viewer.sh)";

test("CpuViewer: lays out, paints opaque regions, finds blocks, and writes the PDF", { skip }, async () => {
  const module = await import(pathToFileURL(js).href);
  await module.default({ module_or_path: fs.readFileSync(path.join(pkg, "umbruch_wasm_bg.wasm")) });
  const viewer = new module.CpuViewer();
  assert.throws(() => viewer.render_region(0, 1, 0, 0, 10, 10), /no document is loaded/);
  const html = `<!DOCTYPE html><style>@page { size: 200px 100px; margin: 0 } body { margin: 0 } nonsense { foo: bar }
    div { width: 50px; height: 40px; background: #f00 }</style><div data-src-line="3">x</div><p style="break-before: page">y</p>`;
  assert.equal(viewer.load(html), 2);
  assert.match(viewer.log, /foo/);
  assert.deepEqual(missingCharacters(viewer.log), []);
  assert.deepEqual([...viewer.page_size(0)], [200, 100]);
  const [block] = viewer.query("[data-src-line]", ["data-src-line"], false);
  assert.equal(block.attributes["data-src-line"], "3");

  // twice the size, from (80, 60) in device pixels: the red box ends at (100, 80)
  const pixels = viewer.render_region(0, 2, 80, 60, 40, 40);
  assert.equal(pixels.length, 40 * 40 * 4);
  const at = (x, y) => [...pixels.subarray(4 * (y * 40 + x), 4 * (y * 40 + x) + 4)];
  assert.deepEqual(at(10, 10), [255, 0, 0, 255]);
  assert.deepEqual(at(30, 10), [255, 255, 255, 255]);
  assert.deepEqual(at(10, 30), [255, 255, 255, 255]);

  assert.throws(() => viewer.render_region(5, 1, 0, 0, 10, 10), /no such page/);
  assert.throws(() => viewer.render_region(0, 0, 0, 0, 10, 10), /scale/);
  assert.equal(Buffer.from(viewer.pdf()).subarray(0, 5).toString(), "%PDF-");
  assert.ok(viewer.render_region(1, 1, 0, 0, 10, 10).length, "still there after the PDF");

  // a link that is broken over two lines has a part on each; its target is on the second page
  viewer.load(`<!DOCTYPE html><style>@page { size: 200px 100px; margin: 10px } body, p { margin: 0; font-size: 16px }</style>
    <p>See <a href="#ref-m\u00fcller/a:1">a link of several words that is too long for one line</a>
    <a href="https://a.test/?a=1&amp;b=2">out</a> <a href="#nowhere">x</a></p><p id="ref-m\u00fcller/a:1" style="break-before: page">y</p>`);
  const links = viewer.links();
  const inside = links.filter(({ href }) => href === "#ref-m\u00fcller/a:1");
  assert.ok(inside.length > 1, "a rectangle for each line");
  assert.ok(inside[1].y >= inside[0].y + inside[0].height / 2);
  for (const { page, target } of inside) assert.deepEqual([page, target.page, target.x, target.y], [0, 1, 10, 10]);
  for (const { x, width } of links) assert.ok(x >= 10 && x + width <= 190.5);
  assert.deepEqual(links.filter(({ target }) => !target).map(({ href }) => href), ["https://a.test/?a=1&b=2", "#nowhere"]);

  // the text of a page: a note is painted before the text it belongs to, the page number is not part of the text
  viewer.load(`<!DOCTYPE html><style>@page { size: 200px 200px; margin: 20px; @bottom-center { content: counter(page) } }
    body, p { margin: 0; font: 16px/20px serif } .note { float: footnote }</style>
    <p>Some <b>words</b> that go on in a second line.<span class="note">A note.</span></p><p style="break-before: page">End</p>`);
  const runs = viewer.text(0);
  const textOf = (found) => found.map((run) => run.words.map(([text]) => text).join("")).join("|");
  const note = runs.filter(({ words }) => /note/.test(words.map(([text]) => text).join("")));
  const text = runs.filter(({ block }) => block !== note[0].block);
  assert.match(textOf(text), /^Some \|words\|\|? ?that go/);
  assert.ok(runs.indexOf(note[0]) < runs.indexOf(text[0]) && note[0].slot > text[0].slot);
  assert.ok(text.every(({ node, role }) => node === text[0].node && role === "P"));
  assert.deepEqual([text[0].words[0][1], text[0].size], [20, 16]);
  assert.ok(text[0].y > 20 && text[0].y < 40 && text.at(-1).y > 40);
  for (const { words } of text) for (const [, x, width] of words) assert.ok(x >= 20 && width > 0 && x + width <= 181, `${x} ${width}`);
  assert.equal(textOf(viewer.text(1)), "End");
  assert.throws(() => viewer.text(2), /no such page/);

  // what is tagged in a paragraph, a cell or an item of a list belongs to it: links, citations, the works they lead to
  viewer.load(`<!DOCTYPE html><p>See <a href="#b" role="doc-biblioref">Ada 2001</a> and <a href="#p">there</a>.</p>
    <table><tr><td id="p">a <a href="#b">link</a> b</td></tr></table><ul><li id="b">Ada: <i>On X</i></li></ul><p id="w" role="doc-biblioentry">Bo: Y</p>`);
  const roles = Object.groupBy(viewer.text(0), ({ block }) => block);
  assert.deepEqual(Object.values(roles).map((found) => [...new Set(found.map(({ node, role }) => `${role} ${node}`))].map((each) => each.split(" ")[0])).sort(),
    [["LBody"], ["Lbl"], ["P"], ["P"], ["TD"]]);

  viewer.load("<p>\u4e2d</p>");
  assert.deepEqual(missingCharacters(viewer.log), ["U+4E2D '\u4e2d'"]);
  viewer.free();
});
