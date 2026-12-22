// quantize.js — VGA-8 color normalization + per-site controls (ISOLATED world)
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// Per-channel BINARY normalization (K's spec, 2026-12-20):
//   f(c) = 0 if c == 0, else 255 — independent per RGB channel.
//   Not luminance, not grayscale, not nearest-color.
//   Special case: pure black foreground (0,0,0) -> white.
//   Backgrounds: alpha > 0 -> black; alpha == 0 -> stay transparent.
//   Color alpha is preserved (only the 3 RGB channels are binned).
//   Coverage: color, borders, outline, SVG fill/stroke.
//   Images (<img>/canvas/video pixels) untouched — CSS-only.
//
// Per-site settings (v0.7.0, K: "granular controls, debuggable"):
//   chrome.storage.local["sites"] = { "<host>": { norm?, struct?, freeze? } }
//   defaults: norm=true, struct=true, freeze=false.
//   norm   off -> stop observing + restore original inline styles
//   struct off -> remove html[data-vga8s] (gates ALL of vga8.css)
//   freeze on  -> keep current binning, stop watching new/re-styled nodes
//   Legacy v0.5.0 "excludeColors" host map migrates to norm=false on boot.
//
// Debug API (messages from the popup, top frame only):
//   vga8ping / vga8stats -> { ok, mode, stats:{elements,writes,rebins,cache,startedAt} }
//   vga8log              -> { lines:[{t,msg},...] }  (ring buffer, last 64)
//   vga8rebin            -> force fresh full sweep
(() => {
  "use strict";

  const VERSION = chrome.runtime.getManifest().version; // single source: manifest.json
  const STORE_KEY = "sites";
  const LEGACY_KEY = "excludeColors";

  // ── state ─────────────────────────────────────────────────────────
  let settings = { norm: true, struct: true, freeze: false };
  const stats = { elements: 0, writes: 0, rebins: 0, startedAt: Date.now() };
  const logLines = [];
  const snapCache = new Map(); // "r,g,b,a" -> normalized css color

  function logLine(msg) {
    logLines.push({ t: new Date().toISOString().slice(11, 23), msg });
    if (logLines.length > 64) logLines.shift();
  }

  function mode() {
    if (!settings.norm) return "excluded";
    if (settings.freeze) return "frozen";
    return "binning";
  }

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
  let started = false;               // normalization pass ran (not excluded)
  // el -> [[prop, oldValue, priority], ...]. WeakMap, not Map: a Map pins
  // every binned element for the page's lifetime (leak on DOM-heavy sites —
  // detached nodes never released). touchedEls is the parallel list that
  // gives restoreAll() its iteration order without strong refs.
  const origins = new WeakMap();
  let touchedEls = [];               // elements with an origins entry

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
      let wrote = 0;
      for (const [p, v] of writes) {
        // skip identical inline value — stops observer feedback loops
        if (el.style.getPropertyValue(p) === v &&
            el.style.getPropertyPriority(p) === "important") continue;
        let list = origins.get(el);
        if (!list) { list = []; origins.set(el, list); touchedEls.push(el); }
        list.push([p, el.style.getPropertyValue(p),
                   el.style.getPropertyPriority(p)]);
        el.style.setProperty(p, v, "important");
        wrote++;
      }
      if (wrote) { stats.elements++; stats.writes += wrote; }
    }
  }

  // undo our writes: back to the exact pre-normalization inline styles
  function restoreAll() {
    for (const el of touchedEls) {
      const list = origins.get(el);
      if (!list) continue;
      for (const [p, v, pri] of list) {
        if (v === "" && pri === "") el.style.removeProperty(p);
        else el.style.setProperty(p, v, pri);
      }
      list.length = 0;
    }
    touchedEls = [];
  }

  function fullPass() {
    try {
      const jobs = [];
      for (const el of document.querySelectorAll("*")) collect(el, jobs);
      apply(jobs);
    } catch (e) {
      logLine("fullPass error: " + e.message);
    }
  }

  // dynamic pages: batch added/re-styled nodes per frame
  const pending = [];
  let scheduled = false;
  let observer = null;

  function flush() {
    scheduled = false;
    try {
      const jobs = [];
      for (const el of pending.splice(0)) collect(el, jobs);
      apply(jobs);
    } catch (e) {
      logLine("flush error: " + e.message);
    }
  }

  function syncObserver() {
    const want = settings.norm && !settings.freeze;
    if (want && !observer) {
      observer = new MutationObserver(onMutations);
      observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      });
    } else if (!want && observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function start() {
    done = new WeakSet();
    started = true;
    pending.length = 0;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fullPass, { once: true });
    } else {
      fullPass();
    }
    syncObserver();
    logLine("start (norm on, freeze " + (settings.freeze ? "on" : "off") + ")");
  }

  function stop() {
    if (observer) { observer.disconnect(); observer = null; }
    restoreAll();
    started = false;
    logLine("stop + restore");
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

  // ── structure gate (all of vga8.css keys off this attribute) ─────
  function applyStruct(on) {
    const el = document.documentElement;
    if (!el) return;
    if (on) el.setAttribute("data-vga8s", "");
    else el.removeAttribute("data-vga8s");
  }

  // ── per-site settings ─────────────────────────────────────────────
  function readSettings(data) {
    let sites = (data && data[STORE_KEY]) || {};
    const legacy = data && data[LEGACY_KEY];
    if (legacy && typeof legacy === "object") {
      for (const h of Object.keys(legacy)) {
        if (legacy[h]) {
          sites[h] = sites[h] || {};
          sites[h].norm = false;
        }
      }
      // one-shot migration; the set() re-triggers onChanged, harmless
      chrome.storage.local.set({ [STORE_KEY]: sites });
      chrome.storage.local.remove(LEGACY_KEY);
      logLine("migrated legacy excludeColors");
    }
    const s = sites[location.hostname] || {};
    return {
      norm: s.norm !== false,
      struct: s.struct !== false,
      freeze: !!s.freeze,
    };
  }

  function applySettings() {
    applyStruct(settings.struct);
    if (settings.norm) {
      if (!started) start();       // first boot, or re-include after exclusion
      else { syncObserver(); logLine("settings synced (" + mode() + ")"); }
    } else {
      stop();
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[STORE_KEY]) return;
    settings = readSettings({ [STORE_KEY]: changes[STORE_KEY].newValue });
    logLine("storage changed -> " + mode());
    applySettings();
  });

  // sync default: struct on (matches vga8.css always-on history) so the
  // theme doesn't flash off for the ms before storage resolves
  applyStruct(true);

  chrome.storage.local.get([STORE_KEY, LEGACY_KEY], (data) => {
    settings = readSettings(data);
    logLine("boot v" + VERSION + " host=" + location.hostname);
    applySettings();
  });

  // ── debug message API (top frame only — iframes each run this too) ──
  const isTop = window.top === window.self;
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!isTop || !msg || typeof msg.type !== "string" ||
        !msg.type.startsWith("vga8")) return;
    if (msg.type === "vga8ping" || msg.type === "vga8stats") {
      sendResponse({
        ok: true,
        mode: mode(),
        stats: {
          elements: stats.elements,
          writes: stats.writes,
          rebins: stats.rebins,
          cache: snapCache.size,
          startedAt: stats.startedAt,
        },
        version: VERSION,
      });
    } else if (msg.type === "vga8log") {
      sendResponse({ lines: logLines.slice() });
    } else if (msg.type === "vga8rebin") {
      if (!settings.norm) {
        sendResponse({ ok: false, mode: mode() });
      } else {
        done = new WeakSet();
        stats.rebins++;
        fullPass();
        sendResponse({ ok: true, mode: mode(), stats: {
          elements: stats.elements, writes: stats.writes,
          rebins: stats.rebins, cache: snapCache.size,
          startedAt: stats.startedAt,
        }});
      }
    }
  });
})();