# VGA-8 — Context / Continuation

*(Project state lives here. Design philosophy lives in DESIGN.md. memories.md only keeps a pointer.)*

## Status (2026-12-17): done for now, all committed + pushed, tree clean
- Repo: `~/Aria-Workspace/projects/VGA-8/`, remote `github.com/0x2c7d/VGA-8`, branch main.
- verify.sh all green, incl. live xdg-mime defaults + pty purity checks.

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

## Brave extension (`brave-extension/`) — added 2026-12-19, quantizer 2026-12-20
- VGA-8 theme for web content + New Tab. MV3, load-unpacked from this dir.
- Files: `manifest.json`, `vga8.css`, `quantize.js`, `main.js`, `newtab.html`, `newtab.js`.
- Approach: **structural, not per-site** — square corners, flat (no shadows/gradients), monospace via fontconfig alias (same resolution as foot), black bg, cyan links / magenta visited, green focus rings, square scrollbars. Icon-font classes get a glyph-font exception list. Plus NTP override: clock/date + DDG search, type-anywhere-to-focus.
- **Quantizer (v0.3.0, K's design):** text/borders/SVG fill+stroke snap to nearest of the **7 non-black** standards, per-channel RGB distance (sum of squared channel deltas); backgrounds always forced black. Black excluded from candidates = contrast guard for free (near-black text always lands on a full-brightness color). `snapCache` Map color→color = pure-function cache; nearest-math once per distinct color, new nodes only read+write. MutationObserver (rAF-batched, WeakSet-deduped) for SPA nodes. Reads batched before writes.
- **Quantizer gotcha:** blanket `* { color/border-color: #fff !important }` in vga8.css **poisons the computed read** (everything computes white → quantizer becomes a no-op). Removed those rules in v0.3.0; html/body keep white as pre-JS fallback, links keep their standard rules (snap to themselves).
- Verified headless (Brave Origin 159, CDP port 9223): #ff6600→red, black-on-white card → black bg + red text (tie red/green/blue → palette order), #808080→white (white d²=48387 < red 48897 — grays genuinely prefer white), #0044cc border→blue, #cc0066 SVG fill→red, #0a0a0a→red, magenta stays magenta, dynamic append → snapped. matchMedia patch + monospace regression-clean.
- `main.js` patches `matchMedia` (world MAIN) so JS color-scheme sniffing also sees dark.
- **Install:** `brave://extensions` → developer mode → Load unpacked → this folder.
- Gotchas learned (2026-12-19, Brave Origin 159 / Chromium 159.0.8154.59):
  - `chrome.userScripts` API absent in this Brave → manifest `content_scripts` instead (no SW needed, core API).
  - content_scripts manifest keys are **`js`/`css`**, not `js_files`/`css_files` — wrong keys fail with "At least one js or css file is required" and the extension silently vanishes from the registry.
  - MV3 extension pages CSP `script-src 'self'` → inline `<script>` in newtab.html dies silently; external `newtab.js`.
  - Headless test rig: `--headless=new --load-extension=<dir> --remote-debugging-port=9222` + CDP eval; **multiple instances on 9222 = ghost results** (old browser answers, new one fails to bind); kill by port, not `pgrep -f` (self-match, exit 143, again).
- Verified headless: probe page → bg rgb(0,0,0), color white, font monospace, color-scheme dark, matchMedia patched; NTP → override active, clock ticking, search focused.

## Open threads
- `brave-extension.crx` + `.pem` at project root — re-packed 2026-12-20 with quantizer (v0.3.0). **Packing gotcha:** `--pack-extension` REFUSES an existing `.pem` ("private key already exists" even with `--key=` pointing at it — Brave quirk, not upstream reuse behavior). Workaround: delete pem+crx, pack fresh, move back. New key = new extension ID; harmless here (K loads unpacked, ID comes from path).
- Known limits (accepted): canvas/images not quantized (CSS can't reach pixels); shadow-DOM not crossed by MutationObserver; gradient parsing skipped (bg gradients die via `background-image:none` anyway).

## History notes
Stale old path `~/K-workspace/Projects/VGA-8/` — dead, don't use.
Older Dec commits: screenshots → Mod+Shift+1/2/3; MoreDetails merged into DESIGN; stale refs removed; xwayland-satellite; verify pty gate measures colors; --dry-run set -e fix; GUI compat layer.

## Environment
CachyOS, niri (autostarts on tty1), fish, foot, fuzzel, micro, yazi, zathura, btop, pcmanfm, brave. Keyboard-first, no animations/wallpaper/DM. foot.ini = palette source of truth.