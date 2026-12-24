# VGA-8 brave-extension — bug log

*(Code-logic review 2026-12-22, full read of quantize.js / popup.js / main.js /
vga8.css / manifest.json / newtab.html+js. K cut: #1 + #3 fixed in v0.7.2,
#2 + #4 fixed in v0.7.3, minor list mostly fixed in v0.7.4, v0.7.5: popup
queue + the restoreAll orphan fix (the big one — see below), v0.7.6: shadow
DOM coverage.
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

## Fixed in v0.7.6 (2026-12-23)

### Shadow DOM coverage gap — FIXED

Open shadow trees are separate trees: `querySelectorAll` and the
document-level MutationObserver don't reach inside, so shadow-hosted UI
(web components, custom-element widgets) stayed un-binned and un-observed.
Fix: `allElements()` expands every open `shadowRoot` (index loop handles
nesting), and the single observer gets an `observe()` call per open shadow
root (mutations inside a shadow root never bubble to an ancestor's
observer). Everything else (`apply`, `restoreAll`, `done`, `selfWrote`)
is element-keyed and needed no change.

Limits: closed shadow roots stay unreachable (`el.shadowRoot === null`);
a shadow root attached after start/rebin is picked up on the next
syncObserver, not live.

## Fixed in v0.7.5 (2026-12-23)

### Popup rapid double-click race — FIXED (queue)

Every popup handler did async `getSites()` → compute → `setFlag()` →
`refresh()`. A fast second click read pre-first-click storage, recomputed
the same target, and the toggle was lost (two quick clicks = no-op instead
of back-to-default). Fix: handlers queue through an `ops` promise chain
(`queue = fn => ops = ops.then(fn).catch(() => {})`) — serialized
read-modify-write; N rapid clicks land in order. Verified by T19: 2 clicks
= key deleted + re-bin, 3 clicks = off, labels correct.

### Orphaned origins list → permanent freeze — FIXED (the big one, found via T19)

`restoreAll()` cleared each origins list (`list.length = 0`) but left the
array in the `origins` WeakMap. The next `apply()` found the existing
(empty) list via `origins.get(el)`, so the `if (!list)` guard didn't fire
and `touchedEls.push(el)` was skipped — writes accumulated in an orphaned
list that `restoreAll` never visits (it iterates `touchedEls`, which stayed
empty). After one restore cycle the next stop was a no-op: our binned
output stayed inline, every later include identical-skipped it (inline ==
output + important), and the page was frozen for good — exclude restored
nothing, include re-wrote nothing, `stats.writes` stuck.

Fix: `origins.delete(el)` in `restoreAll()` instead of `list.length = 0`,
so the next apply recreates the list AND re-registers the element in
`touchedEls`. Rig went 68/70 → 70/70; T19 writes 181 → 271 across the
re-bin cycle (full page re-binned again).

Debugging path worth remembering: the freeze looked like a restore bug but
was a WeakMap/touchedEls desync — symptom (writes frozen + cyan inline)
two steps removed from cause (orphaned list reuse). The temporary
`DBG restore: N els, M entries` log line made it obvious: every stop after
the first cycle restored 0 els despite starts that wrote ~90.

### `stats.elements` counts an element once per start — cosmetic (minor)

`counted` is replaced on every start but `stats.elements` is cumulative, so
elements binned in multiple starts count multiple times (post-reload page:
11 + 11 = 22 for ~11 unique elements). Harmless stat inflation; left as-is
(the number is a "bin events" proxy, not a live-unique count).

## Minor (logged, unscheduled)

- **Popup CSS grays** `#222222`/`#555555` — non-palette (extension chrome,
  not web content; acceptable).

## Clean (no logic bugs found)

main.js (matchMedia patch — document_start ordering correct, `matches:true` for
all prefers-color-scheme queries is K's spec) · newtab.html · manifest.json ·
vga8.css (gate structure, poison rule respected, icon-font list sane).