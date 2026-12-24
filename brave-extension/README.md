# VGA-8 — browser extension

VGA-8 standard theme for Chromium-based browsers (tested: Brave Origin, Chromium 159).

Structural, not per-site: every page gets square corners, flat surfaces
(no shadows/gradients), monospace text (fontconfig alias, same as foot),
black field, green focus rings, square scrollbars. Plus a New Tab
override: clock, date, search, and a tools row — direct access to
locally built tools (ambience, timer), listed in `tools.json`.

## Color normalization (v0.4.0 — K's spec)

Foreground colors are binarized **per channel**: `f(c) = 0 if c = 0,
else 255`, independent per RGB channel. Not luminance, not grayscale,
not nearest-color. Pure black foreground → white (special case).
Applies to text, borders, outlines, SVG fill/stroke, decoration +
column-rule colors. Backgrounds:
non-transparent → black; transparent stays transparent. Color alpha
is preserved (50%-alpha white may look gray — expected). `<img>` /
canvas / video pixels untouched — CSS only.
Results are cached color→color (pure function): the math runs once
per distinct color. New/re-styled nodes caught by MutationObserver
(rAF-batched, style-attribute aware).

Computed colors serialize in the authored color space (Chromium 111+):
a site specifying `oklch()`/`color()`/`lab()` yields those formats back.
Non-`rgb()` values go through a memoized 1×1 canvas roundtrip (clean sRGB
integers). Canvas-converted channels bin `c ≤ 1 → 0` — conversion noise
varies per browser process and can turn a true zero into a 1; the strict
spec applies exactly to `rgb()`/`rgba()` inputs (engine-rounded integers).
Unparseable values are skipped (no write), never guessed.

## Per-site controls + debug (v0.7.0 — popup; v0.7.1 switch fix; v0.7.3 norm probe API; v0.7.5 ops queue — rapid clicks land in order)

Click the toolbar icon for three per-site toggles, all live:

- **COLORS** — normalization on/off. Exclude stops + restores the exact
  original inline styles instantly; include re-bins instantly.
- **STRUCTURE** — the whole structural theme (square/flat/monospace/black)
  on/off. Implemented as `html[data-vga8s]`: every vga8.css rule is gated
  on that attribute, which quantize.js sets/removes from storage state.
- **FREEZE** — keep current binning but stop watching new/re-styled nodes
  (perf on heavy sites; RE-BIN to refresh manually).

Plus debug readouts: MODE line (binning/frozen/excluded), live counters
(elements binned, writes, rebins, cache size), **RE-BIN** (force fresh
sweep), **RESET SITE** (clear all flags for this host), a LOG view
(timestamped quantizer events, last 64) and a STORAGE view (raw `sites`
map). Toggles live in `chrome.storage.local["sites"]` as
`{host: {norm?, struct?, freeze?}}`, defaults true/true/false;
only non-defaults are stored. Legacy v0.5.0 `excludeColors` map
migrates automatically. The debug message API also exposes
`vga8norm {colors:[…]}` → `{result, parsed}` — a direct unit probe of
the binning math (fractional-edge cases are invisible in the DOM because
the engine rounds them on serialization). (v0.7.1: toggles store the actual value when
it differs from the default — v0.7.0 encoded "off = delete key",
which made the two default-ON flags impossible to turn off.)

The popup also accepts `?host=<h>&tab=<tabId>` overrides (used by
`tests/test.mjs` to drive it as a tab); the real toolbar popup passes
neither and behaves identically.

## Install

1. `brave://extensions` (or `chrome://extensions`)
2. Developer mode → **Load unpacked** → select this folder

## Files

- `manifest.json` — MV3; content_scripts ×2 (MAIN: css+matchMedia · ISOLATED: quantize) + popup + NTP override
- `vga8.css` — structural theme (geometry, typography, black field, pseudo-elements)
- `quantize.js` — color normalizer + per-site settings + debug message API (ISOLATED world — chrome.storage is undefined in MAIN). Walks open shadow trees (v0.7.6); closed roots unreachable.
- `main.js` — matchMedia patch (world MAIN): JS color-scheme sniffing also sees dark
- `popup.html` / `popup.js` — per-site controls + debug view (messages the tab's quantizer; top frame only; `?host=&tab=` test hook)
- `tests/` — headless verification rig: `probe.html` + `test.mjs` (CDP over node WebSocket; run instructions in test.mjs header; 78 checks covering every path incl. norm() unit probes, canvas color formats, self-write skip, unique-element stats, newtab focus guard, popup double-click queue, exclude→include restore cycle, shadow DOM binning + observer + restore)
- `newtab.html` / `newtab.js` — New Tab page (external script: MV3 CSP forbids inline); tools row built from `tools.json`
- `tools.json` + `tools/` — local tools launcher manifest + embedded copies (source: `~/Aria-Projects/`, copies shipped on version bump)

## Palette

`000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF`