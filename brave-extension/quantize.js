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
//
// Per-site exclusion (v0.5.0): chrome.storage.local["excludeColors"] is
// a hostname -> true map, toggled from the popup. Excluded site = structure
// theme stays, normalization off. Live toggle: exclude stops the observer
// and restores recorded original inline styles; include re-bins immediately.
(() => {
  "use strict";

  const STORE_KEY = "excludeColors";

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

  let done = new WeakSet();          // replaced on (re)start
  const origins = new Map();         // el -> [[prop, oldValue, priority], ...]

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
        let list = origins.get(el);
        if (!list) { list = []; origins.set(el, list); }
        list.push([p, el.style.getPropertyValue(p),
                   el.style.getPropertyPriority(p)]);
        el.style.setProperty(p, v, "important");
      }
    }
  }

  // undo our writes: back to the exact pre-normalization inline styles
  function restoreAll() {
    for (const [el, list] of origins) {
      for (const [p, v, pri] of list) {
        if (v === "" && pri === "") el.style.removeProperty(p);
        else el.style.setProperty(p, v, pri);
      }
      list.length = 0;
    }
    origins.clear();
  }

  function fullPass() {
    const jobs = [];
    for (const el of document.querySelectorAll("*")) collect(el, jobs);
    apply(jobs);
  }

  // dynamic pages: batch added/re-styled nodes per frame
  const pending = [];
  let scheduled = false;
  let observer = null;
  function flush() {
    scheduled = false;
    const jobs = [];
    for (const el of pending.splice(0)) collect(el, jobs);
    apply(jobs);
  }

  function start() {
    done = new WeakSet();
    pending.length = 0;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fullPass, { once: true });
    } else {
      fullPass();
    }
    observer = new MutationObserver(onMutations);
    observer.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  }

  function stop() {
    if (observer) { observer.disconnect(); observer = null; }
    restoreAll();
  }

  function onMutations(muts) {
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
  }

  // ── per-site exclusion ────────────────────────────────────────────
  let excluded = false;

  function isExcludedHost(map) {
    return !!(map && map[location.hostname]);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[STORE_KEY]) return;
    const now = isExcludedHost(changes[STORE_KEY].newValue);
    if (now === excluded) return;
    excluded = now;
    if (now) stop(); else start();
  });

  chrome.storage.local.get(STORE_KEY, (data) => {
    excluded = isExcludedHost(data[STORE_KEY]);
    if (!excluded) start();
  });
})();