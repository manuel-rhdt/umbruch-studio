// `?latency`: the time from an input event to the second animation frame after it (about when the
// character is on the screen, overestimated by up to a frame), apart for keystrokes while the worker laid
// out a document and the others.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumLatency = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // nearest rank
  function percentile(values, p) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
  }

  const overlaps = (from, to, spans) => spans.some(([a, b]) => a < to && b > from);

  function summary(samples, spans) {
    const idle = [];
    const layout = [];
    for (const [from, to] of samples) (overlaps(from, to, spans) ? layout : idle).push(to - from);
    const part = (values) => ({ count: values.length, p95: percentile(values, 95) });
    return { idle: part(idle), layout: part(layout) };
  }

  function start(target) {
    const samples = [];
    const spans = [];
    const meter = Object.assign(document.createElement("div"), { className: "latency-meter" });
    document.body.append(meter);
    const show = () => {
      const s = summary(samples, spans);
      const text = ({ count, p95 }) => (count ? `p95 ${Math.round(p95)} ms (${count})` : "–");
      meter.textContent = `idle ${text(s.idle)} · during layout ${text(s.layout)}`;
    };
    target.addEventListener(
      "input",
      (event) => {
        const from = event.timeStamp;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            samples.push([from, performance.now()]);
            show();
          }),
        );
      },
      { capture: true },
    );
    show();
    return { layout: (from, to) => spans.push([from, to]) };
  }

  return { percentile, summary, start };
});
