// Which part of a page is painted: what is in view and some margin around it, ahead of the scrolling. Rectangles are
// { x0, x1, y0, y1 } in the coordinates of the page's box, in CSS pixels.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumTiles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const length = ([from, to]) => Math.max(0, to - from);

  // the largest share, up to 1, for which `fits` holds; it holds for 0, and for all below one for which it does
  function largest(fits) {
    if (fits(1)) return 1;
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 12; i++) {
      const middle = (lo + hi) / 2;
      if (fits(middle)) lo = middle;
      else hi = middle;
    }
    return lo;
  }

  // For a page and the view as { left, top, width, height } on the screen: the part of the page that is `visible`,
  // the part to paint (`ahead`), and the part that a tile must have to be kept (`slack`, which is within `ahead`, or
  // a page would be painted for ever). Each is null if there is none. The margin is half a view on each side, or as
  // much of that as the limits allow, in device pixels: the `side` and the `area` of a tile. What is visible is
  // always painted, even if it takes more.
  function plan(page, view, dpr, { side, area }) {
    const span = (at, size) => (share) => {
      const margin = (share * view[size]) / 2;
      return [Math.max(0, view[at] - margin - page[at]), Math.min(page[size], view[at] + view[size] + margin - page[at])];
    };
    const [across, down] = [span("left", "width"), span("top", "height")];
    const within = (along) => largest((share) => length(along(share)) * dpr <= Math.max(side, 1.2 * length(along(0)) * dpr));
    const [shareX, shareY] = [within(across), within(down)];
    const pixels = (share) => length(across(share * shareX)) * length(down(share * shareY)) * dpr * dpr;
    const share = largest((share) => pixels(share) <= Math.max(area, 1.5 * pixels(0)));
    const part = (of) => {
      const [x0, x1] = across(of * share * shareX);
      const [y0, y1] = down(of * share * shareY);
      return x1 > x0 && y1 > y0 ? { x0, x1, y0, y1 } : null;
    };
    return { visible: part(0), slack: part(0.5), ahead: part(1) };
  }

  // A tile for a part of a page, { x, y, w, h }: on whole device pixels, so that it is not resampled.
  function tileFor({ x0, x1, y0, y1 }, dpr) {
    const x = Math.floor(x0 * dpr) / dpr;
    const y = Math.floor(y0 * dpr) / dpr;
    return { x, y, w: Math.ceil((x1 - x) * dpr) / dpr, h: Math.ceil((y1 - y) * dpr) / dpr };
  }

  const covers = (tile, part) =>
    tile.x <= part.x0 + 0.5 && tile.y <= part.y0 + 0.5 && tile.x + tile.w >= part.x1 - 0.5 && tile.y + tile.h >= part.y1 - 0.5;

  return { plan, tileFor, covers };
});
