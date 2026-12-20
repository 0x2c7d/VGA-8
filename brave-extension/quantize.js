// quantize.js — VGA-8 color quantizer
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// Per-element color snapping, K's design (2026-12-20):
//   - every element's color / border-color / SVG fill+stroke snaps to the
//     NEAREST of the 7 non-black standard colors, distance = per-channel
//     RGB delta (sum of squared channel deltas);
//   - every background is forced black;
//   - black is NOT a snap candidate, so near-black text on forced-black
//     backgrounds always lands on a full-brightness color (contrast is
//     structural, not a special case);
//   - snap results are cached color -> color (pure function): the nearest
//     math runs once per distinct color, not per element. New nodes only
//     pay for one style read + write.
(() => {
  "use strict";

  const PALETTE = [
    [255, 255, 255], // FFFFFF
    [255,   0,   0], // FF0000
    [  0, 255,   0], // 00FF00
    [  0,   0, 255], // 0000FF
    [255, 255,   0], // FFFF00
    [  0, 255, 255], // 00FFFF
    [255,   0, 255], // FF00FF
  ];
  const BLACK = "#000000";

  // "r,g,b" -> snapped css color (persists across elements AND pages)
  const snapCache = new Map();

  function parseRGB(str) {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(str);
    if (m) return [+m[1], +m[2], +m[3]];
    // fallback for other computed formats (oklch(), hex-ish...)
    const nums = str.match(/-?\d*\.?\d+/g);
    if (nums && nums.length >= 3) return nums.slice(0, 3).map(Number);
    return null;
  }

  function snap(css) {
    const rgb = parseRGB(css);
    if (!rgb) return null; // "none", "currentcolor" unresolvable, etc.
    const key = (rgb[0] | 0) + "," + (rgb[1] | 0) + "," + (rgb[2] | 0);
    let out = snapCache.get(key);
    if (out === undefined) {
      let best = PALETTE[0], bestD = Infinity;
      for (const [r, g, b] of PALETTE) {
        const dr = rgb[0] - r, dg = rgb[1] - g, db = rgb[2] - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) { bestD = d; best = [r, g, b]; }
      }
      out = "rgb(" + best.join(", ") + ")";
      snapCache.set(key, out);
    }
    return out;
  }

  const COLOR_PROPS = [ // [computed prop, css prop]
    ["color", "color"],
    ["borderTopColor", "border-top-color"],
    ["borderRightColor", "border-right-color"],
    ["borderBottomColor", "border-bottom-color"],
    ["borderLeftColor", "border-left-color"],
  ];
  const SVG_PROPS = [["fill", "fill"], ["stroke", "stroke"]];

  const done = new WeakSet();

  // read phase: one getComputedStyle per element, queue writes
  function collect(el, jobs) {
    if (done.has(el)) return;
    done.add(el);
    const cs = getComputedStyle(el);
    const writes = [["background-color", BLACK]]; // bg always black
    for (const [cp, cssProp] of COLOR_PROPS) {
      const v = snap(cs[cp]);
      if (v) writes.push([cssProp, v]);
    }
    if (el instanceof SVGElement) {
      for (const [cp, cssProp] of SVG_PROPS) {
        const v = snap(cs[cp]);
        if (v) writes.push([cssProp, v]);
      }
    }
    jobs.push({ el, writes });
  }

  function apply(jobs) {
    for (const { el, writes } of jobs) {
      for (const [p, v] of writes) el.style.setProperty(p, v, "important");
    }
  }

  function fullPass() {
    const jobs = [];
    for (const el of document.querySelectorAll("*")) collect(el, jobs);
    apply(jobs);
  }

  // dynamic pages: batch added nodes per frame, skip processed subtrees
  const pending = [];
  let scheduled = false;
  function flush() {
    scheduled = false;
    const jobs = [];
    for (const el of pending.splice(0)) collect(el, jobs);
    apply(jobs);
  }

  new MutationObserver((muts) => {
    let added = false;
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        pending.push(n);
        if (n.querySelectorAll) {
          for (const d of n.querySelectorAll("*")) pending.push(d);
        }
        added = true;
      }
    }
    if (added && !scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  }).observe(document, { childList: true, subtree: true });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fullPass, { once: true });
  } else {
    fullPass();
  }
})();