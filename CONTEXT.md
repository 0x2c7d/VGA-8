# VGA-8 — Context / Continuation

*(Project state lives here. Design philosophy lives in DESIGN.md. memories.md only keeps a pointer.)*

## Status (2026-12-23): v0.7.5 done — popup queue + restoreAll orphan fix, rig 70/70 ×2
- Repo: `~/Aria-Workspace/projects/VGA-8/`, remote `github.com/0x2c7d/VGA-8`, branch main.
- Extension: `brave-extension/` (MV3, unpacked in Brave). Rig: `tests/test.mjs`,
  **70/70 green twice on two browser processes** (v0.7.5). verify.sh (dotfiles)
  all green, incl. live xdg-mime defaults + pty purity checks.

## Structure
- `README.md` = install-only; `DESIGN.md` = single design doc (absorbed MoreDetails.md).
- `bootstrap.sh` — 5 stages: checks → pacman → dotfiles symlinks (backup to `~/.dotfiles-backup/`) → system udev/cmark-bridge/chsh → verify.
- `install.sh` — re-links dotfiles anywhere, `--dry-run`, path-relative. Idempotent, re-runnable.
- `verify.sh` — behavioral checks: pty SGR inspection, not just "loaded OK".
- Every themed file header: `# <app> theme — VGA-8 standard` + palette line `000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF`.

## Roles (desktop-wide)
white = chrome+plain text · cyan = orientation/info/in-motion · yellow = find/warn/attention (marked = yellow bg) · red = error/cut/write-perm · green = copied/read-perm · blue = symlinks/special · magenta = decoration/demotion only (dir ICONS + unset-mode banner, never body text) · black = surface+inversions (hover/active = fg/bg flip).

## Key components + gotchas
- **yazi theme** (`dotfiles/yazi/theme.toml`, yazi 26.9.1): no `[palette]` needed (pure primaries); plain corners on all 9 popups; bends: select-mode = yellow bg, unset-mode = magenta banner, rwx spends state colors. K's verdict: "not perfect but as much as you can do with the colors" — accepted. K deleted the theme2 variant; standard only.
- **xdg-terminal-exec** (`dotfiles/bin/xdg-terminal-exec`): sh wrapper, foot backend (not footclient — no daemon autostart). Fixes "Unable to find terminal" for Terminal=true apps (e.g. micro from pcmanfm).
- **mimeapps.list** (`dotfiles/mime/`): micro = all text/code, zathura-pdf-mupdf = pdf, pcmanfm = dirs, brave = http/https/html/images. Gotcha: "set as default" rewrites replace the symlink — re-run install.sh.
- **yazi openers**: `yazi.toml` uses `prepend_rules` (plain `rules =` WIPES all built-ins — only pdf opened). Enter: text/*+json+xml+shellscript+code-ext globs → micro (block=true), pdf → zathura, text/html → built-in open (brave, matches mimeapps.list). yazi needs TIOCSWINSZ or dies on terminal size (pty drive gotcha).
  - **K's fix (`5734b23`): `%s`, NOT `$@`.** yazi 26.x substitutes `%s`/`%s1` itself; shell `$@` is empty → blank buffer. Run strings double-quoted (`"micro %s"`); single quotes hit a yazi parse bug (K: semicolon issue). `for="unix"` added. Verified via pty.

## Commits (recent)
`5734b23` K's opener fix · `35060a0` openers · `f9a9d92`+`62de81e` xdg-terminal-exec + mimeapps · morning arc: yazi 26.x theme rewrite, foot wrapper, mimeapps defaults (power cut ~09:20 survived everything, committed same morning).

## Chawan (cha) — added 2026-12-17
- `dotfiles/chawan/config.toml` → linked as single file (`chawan:config.toml`), NOT the dir — cha writes runtime files (auto-mailcap etc.) into the config dir; repo stays clean.
- Binary is **`cha`** (Arch packaging choice, not `chawan`). Config path: `~/.config/chawan/config.toml` (cha-config(5)).
- Theme: true-color/true-black pinned, links forced **cyan** via user-style `!important` (UA sheet spends blue on dark / yellow on light per prefers-color-scheme), **yellow** search/marks highlight (`display.highlight-color`), `minimum-contrast = 0` (K: correction dragged colors toward gray — e.g. h1 landing on 116,116,116; foot is already correct). `images = true` + `scripting = true` globally (K's call; doc-recommended alternative is per-site `[[siteconf]]`).
- UA sheet marks `<code>` with `-cha-reverse` (white on black) = already the inversion rule, kept.
- **verify.sh latent bug fixed**: the SGR scanner's `16..231` fallback branch treated bare attribute codes as 256-cube colors — `39` (default-fg) resolved to fake (0,153,255), `22` (normal intensity) to (0,51,0). Cube colors only exist after a `38`/`48` introducer; fallback deleted entirely. chawan exposed both; btop/micro never emitted bare attrs in range.
- **Black surface forced** (K asked "should background be black?"): pages without explicit bg are already black (terminal default); dark-scheme sites serve their own palettes; the exception is hard-coded light sites → user style forces `* { background: #000 !important }` + `* { color: #fff !important }`, cyan links win on specificity (`a[href]` beats `*`). Same move as zathura recolor. Link hints keep magenta channel (black on magenta).

## Brave extension (`brave-extension/`) — added 2026-12-19, v0.7.4 on 2026-12-23
- VGA-8 theme for web content + New Tab. MV3, load-unpacked from this dir.
- Files: `manifest.json`, `vga8.css`, `quantize.js`, `main.js`, `newtab.html`, `newtab.js`.
- Approach: **structural, not per-site** — square corners, flat (no shadows/gradients), monospace via fontconfig alias (same resolution as foot), black bg, cyan links / magenta visited, green focus rings, square scrollbars. Icon-font classes get a glyph-font exception list. Plus NTP override: clock/date + DDG search, type-anywhere-to-focus.
- **Normalization (v0.4.0, K's formal spec — replaced the v0.3.0 nearest-of-7 snap):** per-channel binary `f(c) = 0 if c=0 else 255`, independent per RGB channel; pure black foreground → white (special case). Coverage: color, all 4 borders, outline-color, SVG fill/stroke. Backgrounds: alpha>0 → black, alpha=0 → **stays transparent** (v0.3.0 wrongly blacked everything). Color alpha preserved (rgba output); alpha is part of the cache key. `filter/backdrop-filter: none` kills filter-based shadows (K confirmed blanket). Pseudo-elements: universal selector extended to `*, *::before, *::after` (sites hide shadows/radius in pseudos); their colors covered via inheritance — explicit pseudo color declarations are the accepted residual gap (no inline write path for pseudos).
- **Links decision (K, 2026-12-20): binarize site link colors** — theme's `a{cyan}/a:visited{magenta}` rules REMOVED in v0.4.0 (they poisoned the computed read and overwrote site semantics). Site link colors binarize like everything else.
- **Computed-read poisoning rule (both versions):** any blanket `!important` color rule in vga8.css defeats the binarizer (everything computes the forced value). html/body white = pre-JS fallback only.
- **Dynamic coverage:** important-inline wins later site restyles via cascade; observer additionally watches `attributeFilter:['style']` → `done.delete(el)` + re-collect. Identical-write skip in `apply()` prevents observer feedback loops (self-writes fire style mutations otherwise).
- Verified headless (Brave Origin 159, CDP 9223, 15+2 checks): spec table exact — (0,0,25)→(0,0,255), (128,128,128)→white, (255,102,0)→yellow, (10,10,10)→white, black-on-white→white-on-black-bg; transparent bg stays transparent (empty inline); rgba(200,50,50,0.5)→rgba(255,255,255,0.5); border (0,68,204)→cyan; link #800080→magenta; SVG (204,0,102)→magenta; pseudo radius→0px/shadow→none; filter→none; appended + re-styled nodes re-binarized. matchMedia + monospace regression-clean.
- **Test gotcha:** `location.reload()` under `--load-extension` can inject a STALE content script — restart the headless browser after editing extension files, don't trust a reload.
- **v0.5.0 exclusion (K: "exclude website button… B only")**: popup toggle per hostname; excludes NORMALIZATION ONLY, structure stays. Live both ways: exclude → observer.disconnect() + restore exact recorded original inline styles (origins Map); include → start() re-bins instantly.
- **v0.7.0 granular controls + debug (K, 2026-12-22: "popup needs more granular controls, it would help us debug… all of that and more")**:
  - Storage reworked: `sites` = `{host: {norm?, struct?, freeze?}}`, defaults true/true/false, only non-defaults stored. Legacy `excludeColors` migrates on boot (verified).
  - **STRUCTURE toggle** = `html[data-vga8s]` attribute gate: EVERY vga8.css rule is prefixed with it; quantize.js sets/removes it (shared DOM, ISOLATED world). Set synchronously at boot (default on) so no flash; async storage can turn it off.
  - **FREEZE** = norm stays, observer off (perf on heavy sites); RE-BIN refreshes manually.
  - **Debug message API** (popup → quantizer, TOP FRAME only — `window.top===window.self` guard, iframes each run the content script): `vga8ping`/`vga8stats` → {ok, mode, stats:{elements, writes, rebins, cache, startedAt}, version}; `vga8log` → ring buffer 64 lines (boot, storage changes, errors — fullPass/flush wrapped in try/catch); `vga8rebin` → force sweep (done WeakSet reset, origins kept). No service worker needed — chrome.tabs.sendMessage + sendResponse.
  - **Popup**: MODE line (binning=green, frozen/excluded=yellow, NO QUANTIZER=red + controls disabled), 3 toggles, RE-BIN, RESET SITE, live stats (el/writes/rebins/cache, 1.5s poll), LOG + STORAGE details views. Toggle semantics: writing `true` stores flag, toggling back DELETES the key (returns to default); empty host entries pruned.
  - Verified headless 29/29 (tests/ rig, brave-origin 159 / CDP 9223): struct attr + monospace/radius both ways, norm exclude/restore/re-bin, freeze blocks + unfreeze resumes observer binning, rebin counter, log content, sites round-trip, legacy migration, reset-to-binning.
  - **Rig gotcha (new): hidden tabs pause requestAnimationFrame** — observer flush stalls silently in background tabs; all binning looked like it came from fullPass only. Fix: `Target.activateTarget` on the probe tab (browser-level CDP ws from /json/version). Cost one debugging cycle — the extension was fine, the tab just wasn't visible.
  - **Test gotcha:** identical-value style writes fire NO mutation (nudge the observer with two different writes in one tick); `storage.get` wraps under its key name (`{sites:...}`); `chrome.tabs.query({url: pattern})` rejected `*://127.0.0.1:8081/*` in this build — filter in JS instead.
- **v0.7.1 switch fix (K, 2026-12-22: "Buttons do not work really as switches")**:
  - **Bug:** popup's `setFlag` encoded "off = delete key" — but norm/struct default to ON, so deleting the key meant ON again. Both default-ON toggles could only ever turn ON (press COLORS while ON → key deleted → still ON → looks dead). FREEZE (default false) was accidentally correct.
  - **Fix:** store the actual value when it differs from the default (`DEF` table), delete only when equal. Handler logic was already computing the right target — only setFlag was wrong.
  - **Version source:** quantize.js had `VERSION = "0.7.0"` hardcoded (drift waiting to happen) → now `chrome.runtime.getManifest().version`.
  - **Rig gotcha (big one):** extension page scripts run in an ISOLATED world whose context **CDP never announces** on extension pages — `addScriptToEvaluateOnNewDocument` / default-context eval patch a *different* `chrome.tabs` than popup.js sees. Solution: popup.js got a `?host=&tab=` test hook; rig opens popup.html as a tab with the hook → real DOM clicks (DOM is shared across worlds) → assertions via storage + the probe page. 41/41 green, T11-T13 = full button switch cycles (label, storage, AND quantizer state flip both ways).
- **v0.7.6 — shadow DOM coverage (DONE, 2026-12-23)**:
  - **Gap:** open shadow trees are separate trees — `querySelectorAll` and
    the document-level observer don't reach inside, so shadow-hosted UI
    (web components, custom elements) stayed un-binned and un-observed.
  - **Fix:** `allElements()` expands every open `shadowRoot` (index loop
    handles nesting — hosts found during expansion get their own roots
    expanded); the single MutationObserver gets an `observe()` call per
    open shadow root too (mutations inside a shadow root never reach an
    ancestor's observer). `apply`/`restoreAll`/`done`/`selfWrote` are
    element-keyed — unchanged.
  - **Limits (documented):** closed shadow roots unreachable
    (`el.shadowRoot === null`); shadow roots attached after start/rebin are
    picked up on the next syncObserver, not live.
  - **T20 (8 checks):** binned + black bg, nested shadow, observer sees a
    site restyle inside the root, exclude restores, include re-bins.
    **Test gotcha (cost a debug cycle): `setSites` must be host-keyed** —
    `setSites({norm:false})` writes `sites={"norm":false}` at the TOP
    level, host lookup defaults to norm=TRUE, and the "exclude" silently
    no-ops ("settings synced", no stop). Use
    `setSites({"127.0.0.1": {norm:false}})`. Extension code was correct;
    the test was wrong. Grep-filtering rig output hid the non-DBG lines
    that proved it — dump raw, don't filter while debugging.
  - Rig: **78/78 ×2 on two browser processes**.
- **v0.7.5 — popup double-click race + restoreAll orphan fix (DONE, 2026-12-23)**:
  - **Popup queue:** handlers serialize through an `ops` promise chain
    (`queue = fn => ops = ops.then(fn).catch(()=>{})`) — N rapid clicks land
    in order; 2 clicks = back to default, 3 = off. T19 verifies storage +
    probe color + labels.
  - **THE BIG ONE — orphaned origins list → permanent freeze (found via T19):**
    `restoreAll()` cleared lists (`list.length = 0`) but left them in the
    `origins` WeakMap → next `apply()` reused the empty list without
    re-pushing el to `touchedEls` (the `if (!list)` guard only fires on
    undefined) → writes accumulated in orphaned lists restoreAll never visits
    → next stop was a no-op → binned output stayed inline → every later
    include identical-skipped → **page frozen for good** (exclude restored
    nothing, include re-wrote nothing, writes stuck). Fix: `origins.delete(el)`
    in restoreAll. Rig 68/70 → **70/70 ×2 on two browser processes**;
    T19 writes 181 → 271 across the re-bin cycle.
  - Debugging lesson: symptom (writes frozen + cyan inline) was two steps from
    cause (WeakMap/touchedEls desync). Temporary `DBG restore: N els, M
    entries` log made it obvious — every stop after the first cycle restored
    0 els despite starts writing ~90. Also: `stats.elements` counts an element
    once per start (counted replaced, stat cumulative) — cosmetic, logged.
  - dbg gotchas: `includes("newtab")` also matches chrome://newtab-footer
    (use "newtab.html"); bare top-level await in Runtime.evaluate needs
    async-IIFE wrap; ad-hoc `resp||{err:...}` hides undefined lastError as {}.
  - T19 expectations: after T16 the card's site color is (0,128,255) →
    re-bin = cyan, excluded = rgb(0, 128, 255).
- **v0.7.4 — minor-list batch (2026-12-23, K: "continue with your extension work")**:
  - **Self-write churn fixed:** `apply()` marks written elements (`selfWrote`
    WeakSet); `onMutations` skips them (`stats.skips` in vga8ping). Marks live
    one observer batch (replaced at batch end + observer create). Rig shows
    skips=181 after one load — the wasted re-collect passes are gone.
  - **Ordering bug T16 caught while testing this (real, would bite K's sites):**
    `start()` ran fullPass BEFORE syncObserver → on re-include (storage
    resolves post-load) fullPass writes were never observed → marks never
    replaced → next site restyle of a marked element skipped as false
    self-write, lost until site writes again. Fix: observer connects first +
    fresh marks on observer create (covers rebin-while-frozen).
  - **Freeze overshoot:** flush() returns early when observer null.
  - **stats.elements unique:** `counted` WeakSet alongside `done`.
  - **newtab focus steal:** Ctrl/Cmd/Alt guard on type-anywhere-to-focus.
  - **Coverage tail:** + text-decoration-color, column-rule-color.
    Still out: text-emphasis-color, -webkit-text-stroke-color, scrollbar-color.
  - Rig: **64/64 twice** (T15 skips, T16 unique+restyle-rebin, T17 coverage,
    T18 newtab focus). BUGS.md minor list: 5 fixed/partial, 2 remain
    (popup double-click race — converges; popup grays — accepted chrome).
- **v0.7.3 — #2 + #4 fixed (2026-12-23, K: "continue with your extension work")**:
  - **#2:** cache key = raw parsed values (`p.join(",")`), binning spec-exact
    `c !== 0 ? 255 : 0`. Engine rounds fractional rgb() on serialization, so
    collisions were only reachable via non-rgb formats (now canvas-integerized).
  - **#4:** probe settled it — Chromium 159 serializes computed colors in the
    AUTHORED space (oklch stays oklch, color() stays color; rgb/hex/hwb → rgb()).
    parseRGBA now strict `^rgba?\(` fast path + memoized 1×1 canvas roundtrip
    fallback (covers oklch/lab/color()/color-mix/display-p3; rejects → null).
  - **Canvas gotchas (probe 2026-12-23):** fillStyle sentinel reads back as
    `"#010203"` not `"rgb(1, 2, 3)"` (capture its own serialization for the
    validity check); **oklch→sRGB conversion is process-stable but
    process-variant** — same color renders `(0,33,0)` in one browser process,
    `(1,33,1)` in another (locked at startup; per-tab identical). Canvas path
    bins `c <= 1 → 0` (documented bend, converted values only; 5th parse slot
    flags conversion) so true-zero channels survive ±1 noise. Fast path stays
    spec-exact.
  - **New debug API:** `vga8norm {colors:[…]}` → `{result, parsed}` — direct
    norm() unit probe (fractional/spec cases are invisible in the DOM because
    the engine rounds them on serialization).
  - Rig: **53/53**, run twice on two browser processes (one clean conversion
    variant, one noisy) — eps design holds both ways.
- **v0.7.2 code-logic review + fixes (K, 2026-12-22: "check the code logic for bugs")**:
  - Full read of all extension files. **Full bug log: `brave-extension/BUGS.md`** (fixed/open/minor + clean list).
  - **#1 fixed — memory leak:** `origins` was a Map pinning every binned element forever (detached nodes accumulate on DOM-heavy sites). Now WeakMap + parallel `touchedEls` array for restore iteration.
  - **#3 fixed — dead-popup edge:** popup `main()` catch block re-threw on undefined `tab` (`tab.url` in catch), killing all handler wiring silently. Guarded.
  - (#2 + #4 from this review — fixed in v0.7.3 above.)
  - Minor unscheduled: self-write observer churn, 1-frame freeze overshoot, stats double-count, popup double-click race, popup grays (chrome), newtab Ctrl/Cmd focus-steal, coverage tail (text-decoration-color etc.).
- **MAIN-world gotcha (hard-won):** `chrome.storage`/`chrome.runtime` are **undefined in world MAIN** (page's chrome namespace shadows extension APIs) — v0.5.0's storage gate killed the whole quantizer when it shared main.js's MAIN entry. Fix: second content_scripts entry, ISOLATED world, for quantize.js. matchMedia patch stays MAIN (needs page's window.matchMedia).
- **Unpacked-dir extension ID = path hash**, NOT the pem (pem-derived ID gave chrome-error on the popup URL in testing). Path: sha256 of absolute dir path → first 32 hex → a-p map.
- **v0.6.0 tools row (K: "direct access to your made tools via the new page tab" — no tic-tac-toe, embed ok):** NTP gets a tools row from `tools.json` manifest (`[{name, file}]`); add tool = drop file in `tools/` + one line. Embedded copies of `~/Aria-Projects/{ambience,timer}.html` (both fully self-contained, zero external refs — verified). Opens via target=_blank → chrome-extension://id/tools/*.html. Verified headless: row renders 2 buttons w/ correct hrefs, both tool pages load with correct titles, keyboard UIs present, no JS errors. Headless note: `chrome://newtab` serves Brave's own NTP even with the override — test newtab.html by direct URL.
- `main.js` patches `matchMedia` (world MAIN) so JS color-scheme sniffing also sees dark.
- **Install:** `brave://extensions` → developer mode → Load unpacked → this folder.
- Gotchas learned (2026-12-19, Brave Origin 159 / Chromium 159.0.8154.59):
  - `chrome.userScripts` API absent in this Brave → manifest `content_scripts` instead (no SW needed, core API).
  - content_scripts manifest keys are **`js`/`css`**, not `js_files`/`css_files` — wrong keys fail with "At least one js or css file is required" and the extension silently vanishes from the registry.
  - MV3 extension pages CSP `script-src 'self'` → inline `<script>` in newtab.html dies silently; external `newtab.js`.
  - Headless test rig: `--headless=new --load-extension=<dir> --remote-debugging-port=9222` + CDP eval; **multiple instances on 9222 = ghost results** (old browser answers, new one fails to bind); kill by port, not `pgrep -f` (self-match, exit 143, again).
- Verified headless: probe page → bg rgb(0,0,0), color white, font monospace, color-scheme dark, matchMedia patched; NTP → override active, clock ticking, search focused.

## Open threads
- `brave-extension.crx` + `.pem` at project root — STALE (packed 2026-12-20 at v0.3.0; now v0.7.0). Re-pack when needed (K loads unpacked anyway). **Packing gotcha:** `--pack-extension` REFUSES an existing `.pem` ("private key already exists" even with `--key=` pointing at it — Brave quirk, not upstream reuse behavior). Workaround: delete pem+crx, pack fresh, move back. New key = new extension ID; harmless here (K loads unpacked, ID comes from path).
- Known limits (accepted): canvas/images not quantized (CSS can't reach pixels); shadow-DOM not crossed by MutationObserver; gradient parsing skipped (bg gradients die via `background-image:none` anyway).

## History notes
Stale old path `~/K-workspace/Projects/VGA-8/` — dead, don't use.
Older Dec commits: screenshots → Mod+Shift+1/2/3; MoreDetails merged into DESIGN; stale refs removed; xwayland-satellite; verify pty gate measures colors; --dry-run set -e fix; GUI compat layer.

## Environment
CachyOS, niri (autostarts on tty1), fish, foot, fuzzel, micro, yazi, zathura, btop, pcmanfm, brave. Keyboard-first, no animations/wallpaper/DM. foot.ini = palette source of truth.