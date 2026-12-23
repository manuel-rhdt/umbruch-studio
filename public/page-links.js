// The links of the preview, from the links of the layout (`links` in viewer/src/lib.rs). app.js puts an element
// for each over the painted page.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumPageLinks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Links to other addresses are left out, like those of a relative one, which has no meaning in the page of the
  // editor. `javascript:` must never be followed: a document can come from someone else.
  const EXTERNAL = /^(?:https?|mailto|tel):/i;

  // The links of each page, for the `sizes` ([width, height]) of the pages: { place, url } for a link to the
  // outside, { place, target, label } for one into the document (`target` is { page, x, y }). `place` is in
  // percent of the page, so that the elements follow the zoom.
  function byPage(links, sizes) {
    const pages = sizes.map(() => []);
    for (const { page, x, y, width, height, href, target } of links) {
      const [pageWidth, pageHeight] = sizes[page];
      const percent = (length, whole) => `${(100 * length) / whole}%`;
      const place = {
        left: percent(x, pageWidth),
        top: percent(y, pageHeight),
        width: percent(width, pageWidth),
        height: percent(height, pageHeight),
      };
      // the href of a footnote call is its label ("Footnote 1")
      if (target) pages[page].push({ place, target, label: href.startsWith("#") ? `Go to page ${target.page + 1}` : href });
      else if (EXTERNAL.test(href)) pages[page].push({ place, url: href });
    }
    return pages;
  }

  return { byPage };
});
