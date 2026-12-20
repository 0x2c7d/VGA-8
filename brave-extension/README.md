# VGA-8 — browser extension

VGA-8 standard theme for Chromium-based browsers (tested: Brave Origin, Chromium 159).

Structural, not per-site: every page gets square corners, flat surfaces
(no shadows/gradients), monospace text (fontconfig alias, same as foot),
black field / white text, cyan links, green focus rings, square scrollbars.
Plus a New Tab override: clock, date, search.

## Install

1. `brave://extensions` (or `chrome://extensions`)
2. Developer mode → **Load unpacked** → select this folder

## Files

- `manifest.json` — MV3; content_scripts (css+js, document_start, all frames) + NTP override
- `vga8.css` — the theme
- `main.js` — matchMedia patch (world MAIN): JS color-scheme sniffing also sees dark
- `newtab.html` / `newtab.js` — New Tab page (external script: MV3 CSP forbids inline)

## Palette

`000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF`