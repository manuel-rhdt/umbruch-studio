const test = require("node:test");
const assert = require("node:assert/strict");
const { byPage } = require("../public/page-links.js");

const link = (page, href, target) => ({ page, x: 20, y: 50, width: 100, height: 25, href, ...(target ? { target } : {}) });
const sizes = [[200, 500], [400, 1000]];

test("page links: places are in percent of the page, and every page has a list", () => {
  assert.deepEqual(byPage([link(1, "https://a.test/")], sizes), [
    [],
    [{ place: { left: "5%", top: "5%", width: "25%", height: "2.5%" }, url: "https://a.test/" }],
  ]);
});

test("page links: a link into the document has the place that it goes to", () => {
  const target = { page: 1, x: 10, y: 700 };
  const [[section, note]] = byPage([link(0, "#sec-x", target), link(0, "Footnote 1", target)], sizes);
  assert.deepEqual([section.target, section.label, section.url], [target, "Go to page 2", undefined]);
  assert.equal(note.label, "Footnote 1");
});

test("page links: only addresses that mean something outside the document are followed", () => {
  const hrefs = ["http://a.test", "MAILTO:a@b.test", "tel:+4930", "javascript:alert(1)", " javascript:alert(1)", "data:text/html,x", "chapter.html", "#missing"];
  assert.deepEqual(byPage(hrefs.map((href) => link(0, href)), sizes)[0].map(({ url }) => url), ["http://a.test", "MAILTO:a@b.test", "tel:+4930"]);
});
