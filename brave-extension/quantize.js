// quantize.js — VGA-8 color normalization
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// Per-channel BINARY normalization (K's spec, 2026-12-20):
//   f(c) = 0 if c == 0, else 255 — independent per RGB channel.
//   Not luminance, not grayscale, not nearest-color.
//   Special case: pure black foreground (0,0,0) -> white.
//   Backgrounds: alpha > 0 -> black; alpha == 0 -> stay transparent.
//   Color alpha is preserved (only the 3 RGB channels are binned) —
//   a 50%-alpha white may look gray on black; expected per spec §6.
//   Coverage: color, borders, outline, SVG fill/stroke.
//   Images (<img>/canvas/video pixels) untouched — CSS-only.
// Determinism: f is a pure function, cached color -> color; the math
// runs once per distinct color, new/re-styled nodes pay read+write only.
(() => {
  "use strict";

  const snapCache = new Map(); // "r,g,b" -> normalized css color

  // parses "rgb(r, g, b)", "rgba(r,g,b,a)", "rgb(r g b / a)" -> [r,g,b,a]
  function parseRGBA(str) {
    if (!str || str === "none") return null;
    const m = /rgba?\(([^)]+)\)/.exec(str);
    let nums, alpha = 1;
    if (m) {
      const parts = m[1].split("/");
      nums = parts[0].trim().split(/[,\s]+/).map(Number);
      if (parts.length > 1) {
        alpha = parseFloat(parts[1]);
        if (parts[1].trim().endsWith("%")) alpha /= 100;
        if (isNaN(alpha)) alpha = 1;
      } else if (nums.length === 4) {
        // legacy comma form: rgba(r, g, b, a) — alpha is the 4th number
        alpha = nums[3];
        nums = nums.slice(0, 3);
      }
    } else {
      nums = (str.match(/-?\d*\.?\d+/g) || []).map(Number);
    }
    if (!nums || nums.length < 3 || nums.some(isNaN)) return null;
    return [nums[0], nums[1], nums[2], alpha];
  }

  function norm(css) {
    const p = parseRGBA(css);
    if (!p) return null;
    // alpha in the key: same RGB with different alpha normalizes differently
    const key = (p[0] | 0) + "," + (p[1] | 0) + "," + (p[2] | 0) + "," + p[3];
    let out = snapCache.get(key);
    if (out === undefined) {
      let r = Math.round(p[0]) > 0 ? 255 : 0;
      let g = Math.round(p[1]) > 0 ? 255 : 0;
      let b = Math.round(p[2]) > 0 ? 255 : 0;
      if (r === 0 && g === 0 && b === 0) r = g = b = 255; // black -> white
      out = (p[3] < 1 ? "rgba(" : "rgb(") +
            r + ", " + g + ", " + b +
            (p[3] < 1 ? ", " + p[3] + ")" : ")");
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
    ["outlineColor", "outline-color"],
  ];
  const SVG_PROPS = [["fill", "fill"], ["stroke", "stroke"]];

  const done = new WeakSet();

  // read phase: one getComputedStyle per element, queue writes
  function collect(el, jobs) {
    if (done.has(el)) return;
    done.add(el);
    const cs = getComputedStyle(el);
    const writes = [];
    // background: black iff non-transparent; alpha-0 stays transparent
    const bg = parseRGBA(cs.backgroundColor);
    if (bg && bg[3] > 0) writes.push(["background-color", "rgb(0, 0, 0)"]);
    for (const [cp, cssProp] of COLOR_PROPS) {
      const v = norm(cs[cp]);
      if (v) writes.push([cssProp, v]);
    }
    if (el instanceof SVGElement) {
      for (const [cp, cssProp] of SVG_PROPS) {
        const v = norm(cs[cp]);
        if (v) writes.push([cssProp, v]);
      }
    }
    jobs.push({ el, writes });
  }

  function apply(jobs) {
    for (const { el, writes } of jobs) {
      for (const [p, v] of writes) {
        // skip identical inline value — stops observer feedback loops
        if (el.style.getPropertyValue(p) === v &&
            el.style.getPropertyPriority(p) === "important") continue;
        el.style.setProperty(p, v, "important");
      }
    }
  }

  function fullPass() {
    const jobs = [];
    for (const el of document.querySelectorAll("*")) collect(el, jobs);
    apply(jobs);
  }

  // dynamic pages: batch added/re-styled nodes per frame
  const pending = [];
  let scheduled = false;
  function flush() {
    scheduled = false;
    const jobs = [];
    for (const el of pending.splice(0)) collect(el, jobs);
    apply(jobs);
  }

  new MutationObserver((muts) => {
    let touched = false;
    for (const m of muts) {
      if (m.type === "attributes") {
        // site rewrote our inline style: allow re-collection
        if (m.target.nodeType === 1) {
          done.delete(m.target);
          pending.push(m.target);
          touched = true;
        }
        continue;
      }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        pending.push(n);
        if (n.querySelectorAll) {
          for (const d of n.querySelectorAll("*")) pending.push(d);
        }
        touched = true;
      }
    }
    if (touched && !scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style"],
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fullPass, { once: true });
  } else {
    fullPass();
  }
})();