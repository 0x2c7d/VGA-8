# VGA-8 — browser extension

VGA-8 standard theme for Chromium-based browsers (tested: Brave Origin, Chromium 159).

Structural, not per-site: every page gets square corners, flat surfaces
(no shadows/gradients), monospace text (fontconfig alias, same as foot),
black field, green focus rings, square scrollbars. Plus a New Tab
override: clock, date, search.

## Color quantizer (v0.3.0)

Colors are quantized, not overridden. Every element's computed color /
borders / SVG fill+stroke snaps to the **nearest of the 7 non-black
standards** (white red green blue yellow cyan magenta), distance =
per-channel RGB delta. Backgrounds are always forced black. Black is
not a snap candidate, so near-black text always lands on a full-
brightness color — contrast is structural, not a special case.
Snap results are cached color→color: the nearest-math runs once per
distinct color, not per element. New/dynamic nodes are caught by a
MutationObserver (rAF-batched).

## Install

1. `brave://extensions` (or `chrome://extensions`)
2. Developer mode → **Load unpacked** → select this folder

## Files

- `manifest.json` — MV3; content_scripts (css+js, document_start, all frames) + NTP override
- `vga8.css` — structural theme (geometry, typography, black field)
- `quantize.js` — color quantizer: nearest-of-7 snap + forced black backgrounds
- `main.js` — matchMedia patch (world MAIN): JS color-scheme sniffing also sees dark
- `newtab.html` / `newtab.js` — New Tab page (external script: MV3 CSP forbids inline)

## Palette

`000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF`