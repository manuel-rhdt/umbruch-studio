// What runs over the edge of the page, or over the text beside it: umbruch says nothing about it, so this asks where the
// boxes and the lines of text were put. `overflow(server, html, { kind, pageSize })` returns problems (see problems.js).
//
//   server    a Server of umbruch_wasm
//   pageSize  `page_size_pt` of the rendered document, the size of its first page
//
// Images and decorations are left out, since they may go over the edge on purpose. What is not on the page at all
// is left out too: that is how text is hidden that only a screen reader should find.
import { problem } from "./problems.js";

const BLOCKS = "p, li, dt, dd, td, th, h1, h2, h3, h4, h5, h6, pre, div, blockquote, figure, figcaption, caption, header, footer";
const SELECTOR = `body, table, math, ${BLOCKS}`;
const MAX_PROBLEMS = 100;
const TOLERANCE = 3; // px: a space at the end of a line, rounding

const right = ({ x, width }) => x + width;
const millimeters = (px) => `${Math.max(1, Math.round((px * 25.4) / 96))} mm`;

export function overflow(server, html, { kind, pageSize }) {
  if (!pageSize) return [];
  const { elements = [] } = server.layout(html, { select: { selector: SELECTOR, attributes: ["data-src-line"], lines: true } });
  const first = (pageSize[0] * 96) / 72;

  // The width of each page. If the text area does not fit into the first page, it is one of another size, and its
  // margins are taken to be equal.
  const widths = new Map();
  for (const { tag, fragments } of elements) {
    if (tag !== "body") continue;
    for (const place of fragments) widths.set(place.page, right(place) <= first ? first : right(place) + Math.max(0, place.x));
  }
  const pageWidth = (page) => widths.get(page) ?? first;

  // The columns of a Markdown document, from the blocks of its text (those with a line): [{ x, width }] for each page
  const columns = new Map();
  if (kind === "markdown") {
    for (const { tag, attributes, fragments } of elements) {
      if (attributes["data-src-line"] === undefined || !/^(?:p|h\d|li)$/.test(tag)) continue;
      for (const place of fragments) {
        if (!columns.has(place.page)) columns.set(place.page, []);
        const known = columns.get(place.page);
        if (!known.some(({ x, width }) => x === place.x && width === place.width)) known.push(place);
      }
    }
  }
  const columnOf = (place) => (columns.get(place.page) ?? [])
    .filter((column) => column.x <= place.x + TOLERANCE && right(column) > place.x)
    .reduce((widest, column) => (column.width > (widest?.width ?? 0) ? column : widest), undefined);

  // what spans the columns, such as the title: something in it may be as wide as it is
  const containers = elements.filter(({ tag }) => /^(?:p|h\d|li|dt|dd|div|figure|figcaption|blockquote|header|footer)$/.test(tag)).flatMap(({ fragments }) => fragments);
  const isInside = (place) => containers.some((box) => box.page === place.page && box.x <= place.x + TOLERANCE && right(box) >= right(place) - TOLERANCE
    && box.y <= place.y + place.height / 2 && box.y + box.height >= place.y + place.height / 2);

  const problems = [];
  const reported = []; // the places, so that the cells of a table are not reported again
  let line;
  for (const { tag, attributes, fragments, lines = [] } of elements) {
    if (attributes["data-src-line"] !== undefined) line = Number(attributes["data-src-line"]) + 1;
    if (tag === "body") continue;
    const what = tag === "table" ? "a table" : tag === "math" ? "a formula" : "a line of text";
    for (const place of tag === "table" || tag === "math" ? fragments : lines) {
      const width = pageWidth(place.page);
      let severity;
      let message;
      if (place.x < width && right(place) > width + TOLERANCE) message = `${what} runs ${millimeters(right(place) - width)} over the right edge`;
      else if (place.x < -TOLERANCE && right(place) > 0) message = `${what} runs ${millimeters(-place.x)} over the left edge`;
      else {
        const column = columnOf(place);
        const over = column ? right(place) - right(column) : 0;
        if (over <= TOLERANCE || isInside(place)) continue;
        const next = columns.get(place.page).some((other) => other.x >= right(column) && other.x < right(place) - TOLERANCE);
        message = next ? `${what} runs ${millimeters(over)} into the next column` : `${what} is ${millimeters(over)} wider than the text`;
        if (!next) severity = "warning";
      }
      const top = place.y + place.height / 2;
      if (reported.some((other) => other.page === place.page && other.x <= place.x + TOLERANCE && top >= other.y && top <= other.y + other.height)) continue;
      reported.push(place);
      const where = `page ${place.page + 1}${line && kind === "markdown" ? `, line ${line} of main.md` : ""}`;
      problems.push({ ...problem("content_overflow", `${message} (${where})`, { severity }), page: place.page + 1, ...(line && kind === "markdown" && { line }) });
      if (problems.length === MAX_PROBLEMS) return problems;
      break; // the first place of an element is enough
    }
  }
  return problems;
}
