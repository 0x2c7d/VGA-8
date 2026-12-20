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
Applies to text, borders, outlines, SVG fill/stroke. Backgrounds:
non-transparent → black; transparent stays transparent. Color alpha
is preserved (50%-alpha white may look gray — expected). `<img>` /
canvas / video pixels untouched — CSS only.
Results are cached color→color (pure function): the math runs once
per distinct color. New/re-styled nodes caught by MutationObserver
(rAF-batched, style-attribute aware).

## Exclude a site (v0.5.0 — popup toggle)

Click the toolbar icon → **COLORS: ON — exclude**. Toggles the
normalization off for the current site only (structure theme stays on).
Per-hostname, persistent, live: excluding stops + restores the exact
original inline styles instantly; including re-bins instantly.

## Install

1. `brave://extensions` (or `chrome://extensions`)
2. Developer mode → **Load unpacked** → select this folder

## Files

- `manifest.json` — MV3; content_scripts ×2 (MAIN: css+matchMedia · ISOLATED: quantize) + popup + NTP override
- `vga8.css` — structural theme (geometry, typography, black field, pseudo-elements)
- `quantize.js` — color normalizer: per-channel binarize + exclusion gate (ISOLATED world — chrome.storage is undefined in MAIN)
- `main.js` — matchMedia patch (world MAIN): JS color-scheme sniffing also sees dark
- `popup.html` / `popup.js` — exclude-site toggle
- `newtab.html` / `newtab.js` — New Tab page (external script: MV3 CSP forbids inline); tools row built from `tools.json`
- `tools.json` + `tools/` — local tools launcher manifest + embedded copies (source: `~/Aria-Projects/`, copies shipped on version bump)

## Palette

`000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF`