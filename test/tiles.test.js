const test = require("node:test");
const assert = require("node:assert/strict");
const { plan, tileFor, covers } = require("../public/tiles.js");

const PHONE = { side: 4096, area: 4e6 };
const size = (tile, dpr) => [tile.w * dpr, tile.h * dpr].map(Math.round);

test("tiles: a page zoomed in on a phone is painted wherever it is in view", () => {
  // an iPhone 16 Pro at 169%: the view is 2.25 million device pixels, with all of its margin 9 million
  const view = { left: 0, top: 154, width: 402, height: 622 };
  const page = { left: -80, top: -900, width: 1341, height: 1898 };
  const { visible, slack, ahead } = plan(page, view, 3, PHONE);
  assert.deepEqual(visible, { x0: 80, x1: 482, y0: 1054, y1: 1676 });
  const tile = tileFor(ahead, 3);
  assert.ok(covers(tile, visible), "no blank strip at the top and the bottom");
  assert.ok(covers(tile, slack), "or it would be painted for ever");
  assert.ok(ahead.y0 < visible.y0 - 50 && ahead.x0 < visible.x0 - 30, "with a margin on all sides");
  const [w, h] = size(tile, 3);
  assert.ok(w * h < 4.05e6 && w * h > 3.8e6, `${w} x ${h}`);
});

test("tiles: a page that fits is painted with half a view around", () => {
  const view = { left: 0, top: 0, width: 1000, height: 800 };
  const { ahead, slack } = plan({ left: 100, top: -600, width: 800, height: 3000 }, view, 1, { side: 4096, area: 4096 * 4096 });
  assert.deepEqual(ahead, { x0: 0, x1: 800, y0: 200, y1: 1800 });
  assert.deepEqual(slack, { x0: 0, x1: 800, y0: 400, y1: 1600 });
  assert.deepEqual(plan({ left: 0, top: 5000, width: 800, height: 1000 }, view, 1, PHONE), { visible: null, slack: null, ahead: null });
});

test("tiles: whatever the page, the view and the limits, a tile covers what makes it good, and is not too large", () => {
  let seed = 1;
  const random = (from, to) => from + (to - from) * ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < 20000; i++) {
    const dpr = [1, 1.25, 2, 2.625, 3][i % 5];
    const view = { left: random(0, 500), top: random(0, 200), width: random(200, 2600), height: random(200, 1500) };
    const scale = Math.exp(random(-2, 3.4));
    const page = { left: random(-3000, 1000), top: random(-6000, 2000), width: 794 * scale, height: 1123 * scale };
    const limits = i % 2 ? PHONE : { side: 4096, area: 4096 * 4096 };
    const { visible, slack, ahead } = plan(page, view, dpr, limits);
    if (!ahead) {
      assert.equal(visible ?? slack, null);
      continue;
    }
    const tile = tileFor(ahead, dpr);
    if (slack) assert.ok(covers(tile, slack));
    if (visible) assert.ok(covers(tile, visible) && covers(tileFor(slack, dpr), visible));
    const inView = visible ? (visible.x1 - visible.x0) * (visible.y1 - visible.y0) * dpr * dpr : 0;
    const [w, h] = size(tile, dpr);
    assert.ok((w - 2) * (h - 2) <= Math.max(limits.area, 1.5 * inView), `${w} x ${h}`);
    assert.ok(tile.x >= 0 && tile.y >= 0 && tile.x + tile.w <= page.width + 2 / dpr && tile.y + tile.h <= page.height + 2 / dpr);
  }
});
