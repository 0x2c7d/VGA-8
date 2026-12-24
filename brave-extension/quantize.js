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
//   vga8norm {colors:[..]} -> { ok, result:[cssOrNull,...] }  norm() unit probe
//
// v0.7.4 minor-list batch: self-write skip (our inline writes no longer
// re-trigger collection), unique-element stats, flush overshoot guard,
// coverage tail (text-decoration-color, column-rule-color).
(() => {
  "use strict";

  const VERSION = chrome.runtime.getManifest().version; // single source: manifest.json
  const STORE_KEY = "sites";
  const LEGACY_KEY = "excludeColors";

  // ── state ─────────────────────────────────────────────────────────
  let settings = { norm: true, struct: true, freeze: false };
  const stats = { elements: 0, writes: 0, rebins: 0, skips: 0, startedAt: Date.now() };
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
  // STRICT: only rgb()/rgba() take the regex path. Everything else
  // (oklch/lab/color(srgb)/color-mix/display-p3) goes through a canvas
  // roundtrip. Probe 2026-12-23 (Chromium 159): computed colors serialize
  // in the AUTHORED color space — oklch stays "oklch(...)", color() stays
  // "color(...)"; only rgb/hex/hwb authoring serializes as rgb()/rgba().
  // The old number-extraction fallback read L/chroma/hue as RGB channels
  // (BUGS #4). Canvas returns clean integer sRGB + non-premultiplied alpha.
  const cvCanv = document.createElement("canvas");
  cvCanv.width = cvCanv.height = 1;
  const cvCtx = cvCanv.getContext("2d", { willReadFrequently: true });
  const cvMemo = new Map(); // css string -> [r,g,b,a] | null

  function viaCanvas(str) {
    const hit = cvMemo.get(str);
    if (hit !== undefined) return hit;
    let out = null;
    // validity probe: capture the sentinel's OWN serialization (Chromium
    // reads it back as "#010203", not "rgb(1, 2, 3)" — comparing against a
    // literal failed and garbage colors got painted with the sentinel)
    cvCtx.fillStyle = "#010203";
    const sentinel = cvCtx.fillStyle;
    cvCtx.fillStyle = str;
    if (cvCtx.fillStyle !== sentinel) {
      cvCtx.clearRect(0, 0, 1, 1);
      cvCtx.fillRect(0, 0, 1, 1);
      const d = cvCtx.getImageData(0, 0, 1, 1).data;
      // 5th slot = "converted" flag: canvas output carries ±1 noise at
      // channel boundaries (probe 2026-12-23: a browser process locks in
      // one conversion variant at startup — oklch(0.2 0.1 150) renders
      // (0,33,0) in one process, (1,33,1) in another, stable per process).
      // norm() applies a ≤1 epsilon only on converted values.
      out = [d[0], d[1], d[2], d[3] / 255, 1];
    }
    cvMemo.set(str, out);
    return out;
  }

  function parseRGBA(str) {
    if (!str || str === "none") return null;
    const m = /^rgba?\(([^)]+)\)/.exec(str);
    if (!m) return viaCanvas(str);
    let nums, alpha = 1;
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
    if (!nums || nums.length < 3 || nums.some(isNaN)) return null;
    return [nums[0], nums[1], nums[2], alpha];
  }

  function norm(css) {
    const p = parseRGBA(css);
    if (!p) return null;
    // key on the RAW values — identical input -> identical key, no truncation
    // collisions (BUGS #2: `|0` keys made 0.4 and 0.6 the same entry).
    // alpha in the key: same RGB with different alpha normalizes differently
    const key = p.join(",");
    let out = snapCache.get(key);
    if (out === undefined) {
      // K's spec: f(c) = 0 if c == 0 else 255, per channel. Exact for
      // rgb()/rgba() inputs (computed values are engine-rounded integers).
      // Canvas-converted inputs get c <= 1 -> 0: their ±1 startup noise
      // would otherwise flip true-zero channels to 255. Documented bend,
      // converted path only.
      const conv = !!p[4];
      const bin = c => (conv ? (c > 1 ? 255 : 0) : (c !== 0 ? 255 : 0));
      let r = bin(p[0]);
      let g = bin(p[1]);
      let b = bin(p[2]);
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
    ["textDecorationColor", "text-decoration-color"], // colored underlines
    ["columnRuleColor", "column-rule-color"],
  ];
  const SVG_PROPS = [["fill", "fill"], ["stroke", "stroke"]];

  let done = new WeakSet();          // replaced on (re)start
  let counted = new WeakSet();       // unique-elements stat; replaced with done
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

  // Self-write marker: elements we wrote to this observer batch. Our inline
  // writes fire style mutations otherwise — onMutations skips marked elements
  // (stats.skips) instead of re-collecting them (v0.7.4: churn fix). Marks
  // live exactly one observer batch: replaced at the end of onMutations and
  // on (re)start, so a LATER site restyle of a marked element is never lost
  // — only a site write landing in the same microtask window as ours is
  // (self-healing: the site's next write wins).
  let selfWrote = new WeakSet();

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
        selfWrote.add(el);
        wrote++;
      }
      if (wrote) {
        if (!counted.has(el)) { counted.add(el); stats.elements++; }
        stats.writes += wrote;
      }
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
      // delete, NOT list.length = 0: an emptied-but-present list makes the
      // next apply() reuse it WITHOUT re-pushing el to touchedEls (the
      // `if (!list)` guard only fires on undefined) — writes then land in
      // an orphaned list restoreAll never visits, so the next stop is a
      // no-op, our output stays inline, and every later include
      // identical-skips: permanent freeze. Found via T19 (v0.7.5).
      origins.delete(el);
    }
    touchedEls = [];
  }

  // Open shadow trees are separate trees: querySelectorAll — and the
  // document-level observer — don't reach inside them. Expand every open
  // shadowRoot; the index loop handles nesting (shadow hosts found during
  // expansion get their own roots expanded too). Closed roots
  // (el.shadowRoot === null) stay unreachable — documented limit.
  function allElements() {
    const els = Array.from(document.querySelectorAll("*"));
    for (let i = 0; i < els.length; i++) {
      const sr = els[i].shadowRoot;
      if (sr) for (const c of sr.querySelectorAll("*")) els.push(c);
    }
    return els;
  }

  function fullPass() {
    try {
      const jobs = [];
      for (const el of allElements()) collect(el, jobs);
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
    // overshoot guard: freeze/exclude disconnects the observer between
    // schedule and rAF fire — a stale flush would bin nodes the user just
    // excluded (v0.7.4 minor list)
    if (!observer) return;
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
      const opts = {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      };
      observer.observe(document, opts);
      // one observer, many roots: mutations inside a shadow root never
      // reach an ancestor's observer, so each open shadow root needs its
      // own observe() call. Roots attached after this point are picked up
      // on the next start/rebin (documented limit, v0.7.6).
      for (const el of allElements()) {
        const sr = el.shadowRoot;
        if (sr) observer.observe(sr, opts);
      }
      // fresh marks on (re)connect: stale marks from unobserved writes
      // (fullPass before connect, rebin-while-frozen) would otherwise
      // swallow the next site restyle of a marked element
      selfWrote = new WeakSet();
    } else if (!want && observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function start() {
    done = new WeakSet();
    counted = new WeakSet();
    started = true;
    pending.length = 0;
    // observer BEFORE fullPass: our writes must be observed, or their
    // selfWrote marks never get replaced (marks swap inside onMutations
    // only) and the next site restyle of a marked element is skipped as
    // a false self-write — lost until the site writes again. Found via
    // T16: re-include ran fullPass pre-connect (storage resolves post-
    // load), card stayed marked, site restyle skipped.
    syncObserver();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fullPass, { once: true });
    } else {
      fullPass();
    }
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
        // site rewrote our inline style: allow re-collection — unless the
        // write was OURS (selfWrote marks this batch's writes)
        if (m.target.nodeType === 1) {
          if (selfWrote.has(m.target)) { stats.skips++; continue; }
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
    // marks live exactly one observer batch (see selfWrote note)
    selfWrote = new WeakSet();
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
          skips: stats.skips,
          cache: snapCache.size,
          startedAt: stats.startedAt,
        },
        version: VERSION,
      });
    } else if (msg.type === "vga8log") {
      sendResponse({ lines: logLines.slice() });
    } else if (msg.type === "vga8norm") {
      // direct norm() probe — unit-test the binning without DOM indirection.
      // parsed[] = raw parseRGBA() output, for debugging the pipeline.
      const colors = Array.isArray(msg.colors) ? msg.colors.slice(0, 16) : [];
      sendResponse({ ok: true,
        result: colors.map(c => norm(String(c))),
        parsed: colors.map(c => parseRGBA(String(c))) });
    } else if (msg.type === "vga8rebin") {
      if (!settings.norm) {
        sendResponse({ ok: false, mode: mode() });
      } else {
        done = new WeakSet();
        counted = new WeakSet();
        stats.rebins++;
        fullPass();
        sendResponse({ ok: true, mode: mode(), stats: {
          elements: stats.elements, writes: stats.writes,
          rebins: stats.rebins, skips: stats.skips, cache: snapCache.size,
          startedAt: stats.startedAt,
        }});
      }
    }
  });
})();