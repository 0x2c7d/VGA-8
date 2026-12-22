# VGA-8 brave-extension — bug log

*(Code-logic review 2026-12-22, full read of quantize.js / popup.js / main.js /
vga8.css / manifest.json / newtab.html+js. K cut: #1 + #3 fixed in v0.7.2;
rest logged, not yet scheduled. Status: fixed / open / verify / minor.)*

## Fixed

### #1 — Memory leak: `origins` Map pinned every binned element (quantize.js) — FIXED v0.7.2
`done` was a WeakSet but `origins` was a plain Map: every element we ever bin
was held by a strong reference for the page's lifetime. On DOM-heavy sites
(virtualized lists, feeds, SPAs) detached nodes accumulated forever; only
exclude/RESET cleared it. It was a Map because `restoreAll()` needed iteration.
**Fix:** `origins` → WeakMap + parallel `touchedEls` array for restore order.
Regression covered by T3/T10 (restore-exact + re-bin cycles).

### #3 — Popup died silently when `tab` was undefined (popup.js main()) — FIXED v0.7.2
`new URL(tab.url)` threw inside try; the catch block evaluated `tab.url` again —
if `tab` was undefined the catch re-threw, `main()` rejected before any handler
was wired: every button dead, no visible error. The `tabId` line already guarded
null; the URL line now guards `tab && tab.url`, fallback `"?"`.

## Open

### #2 — Cache key ≠ output: fractional channels collide (quantize.js norm())
Cache key uses `p[0] | 0` (truncate); output uses `Math.round`. Inputs 0.4 and
0.6 both key as `"0"` — first one wins, second gets the wrong bin. Spec also
bent: `Math.round(c) > 0` maps 0 < c < 0.5 → 0, but K's spec is
`f(c) = 0 if c==0 else 255` (0.3 → 255). Integer computed colors unaffected;
only fractional serializations (modern Chromium can emit them).
**Fix shape:** key on the same rounded value the output uses; test `> 0` not `round > 0`.
K: fold into a later quantize pass.

### #4 — parseRGBA fallback dangerous for non-rgb() computed formats (quantize.js)
If Chromium ever serializes a computed color as `oklch(...)` / `color(srgb ...)`,
the number-extraction fallback reads L/chroma/hue as RGB channels (oklch L=0.2,
a dark color, would bin to 255). Believed computed `color` stays `rgb()` in
practice, but failure is silent.
**Verify:** one probe test on a modern site (oklch-specified color) before trusting.

## Minor (logged, unscheduled)

- **Self-write churn** (quantize.js): our inline writes fire style mutations →
  observer re-collects each element next frame. No loop (identical-skip catches
  it), but wasted pass on heavy sites. A self-write marker would skip it.
- **1-frame freeze overshoot**: an rAF flush already scheduled runs once after
  freeze disconnects the observer. Harmless.
- **`stats.elements` double-counts** re-styled elements — counts write events,
  not unique elements. Cosmetic in the popup readout.
- **Rapid double-click race** (popup.js): async storage means a second click can
  read a stale label; both clicks usually resolve to the same target. Converges
  via the 1.5s poll.
- **Popup CSS grays** `#222222`/`#555555` — non-palette (extension chrome, not
  web content; acceptable).
- **newtab keydown steals focus on Ctrl/Cmd combos**: `e.key.length === 1` is
  true for copy-shortcut keys. One `e.ctrlKey || e.metaKey` check fixes it.
- **Coverage tail** (gaps, not bugs): `text-decoration-color` (colored
  underlines) not binned; `column-rule-color`, `text-emphasis-color`,
  `-webkit-text-stroke-color`, `scrollbar-color` untouched.

## Clean (no logic bugs found)

main.js (matchMedia patch — document_start ordering correct, `matches:true` for
all prefers-color-scheme queries is K's spec) · newtab.html · manifest.json ·
vga8.css (gate structure, poison rule respected, icon-font list sane).