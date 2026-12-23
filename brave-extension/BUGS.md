# VGA-8 brave-extension — bug log

*(Code-logic review 2026-12-22, full read of quantize.js / popup.js / main.js /
vga8.css / manifest.json / newtab.html+js. K cut: #1 + #3 fixed in v0.7.2,
#2 + #4 fixed in v0.7.3, minor list mostly fixed in v0.7.4.
Status: fixed / open / verify / minor.)*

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

## Fixed in v0.7.3 (2026-12-23)

### #2 — Cache key ≠ output: fractional channels collide — FIXED v0.7.3
Key now `p.join(",")` (raw parsed values — identical input → identical key,
no `|0` truncation collisions); binning is spec-exact `c !== 0 ? 255 : 0`.
Probe finding: Chromium 159 ROUNDS fractional rgb() on computed-style
serialization (`rgb(0.4, 0.6, 0.3)` → `rgb(0, 1, 0)`), so the collision was
only reachable via non-rgb formats — which #4's canvas path now integerizes.
New debug API `vga8norm {colors:[…]}` → `{result, parsed}`: direct norm()
unit probe, makes the fractional/spec cases observable (the engine rounds
them away in the DOM). T14 covers collision pair, 0<c<0.5, black→white, alpha.

### #4 — parseRGBA fallback dangerous for non-rgb() computed formats — FIXED v0.7.3
Probe (2026-12-23, Chromium 159): computed colors serialize in the **authored
color space** — `oklch(0.2 0.1 150)` stays `oklch(...)`, `color(srgb …)` stays
`color(…)`, `lab()` stays `lab()`; only rgb/hex/hwb authoring serializes as
`rgb()/rgba()`. The old number-extraction fallback read L/chroma/hue as RGB
channels — real bug, not theoretical.
**Fix:** strict `^rgba?\(` fast path; everything else through a memoized 1×1
canvas roundtrip (`fillStyle` → `getImageData` → clean sRGB integers,
non-premultiplied alpha). Two probe findings baked in:
- Sentinel readback is `"#010203"`, NOT `"rgb(1, 2, 3)"` — comparing against
  a literal made the validity check always pass; garbage got painted with the
  sentinel color. Fix: capture the sentinel's own serialization first.
- **oklch→sRGB conversion noise:** each browser PROCESS locks in one variant
  at startup — `oklch(0.2 0.1 150)` renders `(0,33,0)` in one process,
  `(1,33,1)` in another (stable per process, per-tab identical; transient
  early-page shifts observed too). True-zero channels can read as 1 → strict
  binning would flip them to 255. **Documented bend:** canvas-converted values
  bin `c <= 1 → 0` (5th parse slot flags converted); the rgb()/rgba() fast
  path keeps spec-exact `!== 0` (computed values there are engine-rounded
  integers). Verified: 53/53 twice on two different browser processes (one
  clean variant, one noisy).
Canvas covers oklch/oklab/lab/lch/color()/color-mix/display-p3 — anything the
canvas fillStyle setter accepts; rejects → null (safe skip, no write).

## Fixed in v0.7.4 (2026-12-23) — minor-list batch

### Self-write churn — FIXED
`apply()` marks written elements in `selfWrote` (WeakSet); `onMutations`
skips marked elements (`stats.skips` counter, exposed in vga8ping) instead
of re-collecting. Marks live exactly one observer batch (replaced at batch
end + on observer (re)connect). Effect visible in the rig: skips=181 after
one page load — every fullPass write used to cost a wasted re-collect pass.
**T16 found a real ordering bug while testing this:** `start()` ran
`fullPass()` BEFORE `syncObserver()`, so on re-include (storage resolves
post-load) the fullPass writes were never observed → marks never replaced →
the next site restyle of a marked element was skipped as a false self-write
and lost until the site wrote again. Fix: observer connects first; also
fresh marks on the observer create branch (covers rebin-while-frozen).
Remaining accepted hole: a site write landing in the SAME microtask window
as our write to the same element is skipped once — self-healing (next write
wins).

### 1-frame freeze overshoot — FIXED
`flush()` returns early when `observer` is null: a flush scheduled before
freeze/exclude disconnect no longer bins stale pending nodes.

### `stats.elements` double-count — FIXED
`counted` WeakSet (replaced with `done` on start/rebin): elements counted
once. T16 asserts restyle bumps `writes`, not `elements`.

### newtab Ctrl/Cmd focus steal — FIXED
`e.ctrlKey || e.metaKey || e.altKey` guard before the type-anywhere focus.
T18 covers Ctrl/Cmd/Alt no-steal + plain-key focus.

### Coverage tail — PARTIALLY fixed
`text-decoration-color` (colored underlines) + `column-rule-color` now
binned (T17). Still untouched: `text-emphasis-color`,
`-webkit-text-stroke-color`, `scrollbar-color` (scrollbar is vga8.css
territory anyway).

## Minor (logged, unscheduled)

- **Rapid double-click race** (popup.js): async storage means a second click
  can read a stale label; both clicks usually resolve to the same target.
  Converges via the 1.5s poll.
- **Popup CSS grays** `#222222`/`#555555` — non-palette (extension chrome,
  not web content; acceptable).

## Clean (no logic bugs found)

main.js (matchMedia patch — document_start ordering correct, `matches:true` for
all prefers-color-scheme queries is K's spec) · newtab.html · manifest.json ·
vga8.css (gate structure, poison rule respected, icon-font list sane).