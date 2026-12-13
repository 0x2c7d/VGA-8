# Design notes — the ideas behind this environment

*Written from a live survey of the running system (2026-12-13). Companion to README.md:
the README says *what* is installed; this says *why it looks like this*.*

---

## 1. The machine and the OS underneath

**ThinkPad A485** — AMD Ryzen 5 PRO 2500U (4c/8t Zen, Radeon Vega igpu), 10 GiB RAM,
10 GiB swap, 237 GB NVMe on **btrfs**. Firmware R0WET67W.

**CachyOS** (rolling Arch). The choice is not decorative: CachyOS ships a performance-
tuned kernel, `ananicy-cpp` (process priority daemon, visible running), btrfs-centric
defaults, and the `cachyos-fish-config` that fish's config sources (guarded, so the
dotfiles survive on plain Arch too). Rolling release means the cmark soname skew in
§6 is a *normal hazard*, not an accident — and the bridge pattern is the response.

1014 packages installed, 185 explicitly. The explicitly-installed set maps almost
exactly onto the bootstrap package list — the env is small, chosen, and reproducible.

## 2. The stack, and what each choice is *for*

```
niri 26.04          scrollable-tiling Wayland compositor — the WM
fish 4.9.3          login shell; auto-execs niri-session on tty1
foot 1.28           terminal — and the *source of truth for the whole palette*
fuzzel              Wayland launcher (Mod+Ctrl+Return)
micro               $EDITOR / $VISUAL, vga8 colorscheme
yazi                file manager (with cwd-preserving `y` wrapper in fish)
zathura(+pdf-mupdf) PDF reader, recolored onto black paper
btop                system monitor, vga8.theme
PipeWire            audio; wpctl directly for volume keys
xdg-desktop-portal-gtk  portals: screenshots, file dialogs
xwayland-satellite  X11 app support without a full X org
Brave (--ozone-platform=wayland)  browser, ELECTRON_OZONE hints set in niri misc
```

**niri** was picked for four reasons, in order of weight:

1. **Keyboard-first by construction.** Every action has a keybind; the pointer is
   for text, not navigation. This is the 80s contract restored — the terminal era's
   assumption that the keyboard is the primary channel — and it's why the setup
   tolerates the absence of a taskbar, tray, or start menu.
2. **Infinite workspace within a single screen.** The scrollable model stacks
   columns vertically and scrolls through them, so a small screen (a laptop panel,
   a mobile-class display) gets *unbounded* workspace without needing more of it.
   Workspaces are a horizontal axis; the scroll is the depth. On a 1080p panel that
   would otherwise be chopped into grid cells, this is the difference between
   "windows" and "a document."
1. **Performance over Hyprland.** Hyprland is the popular Wayland compositor, but
   niri (Rust, smithay, minimal deps) is the leaner path to the same responsiveness —
   fewer moving parts, no config surface area that fights you, and scrolling that
   stays smooth on modest GPUs. On a Vega-igpu ThinkPad, the choice between them is
   also a choice between "fast enough to feel instant" and "fast enough to feel
   instant *and* understandable."
1. **Keybinds that compose cleanly.** Mod+direction for focus, Mod+Ctrl+direction
   for movement, numbers for workspaces — one grammar, no per-app dialects. The
   config is modular (`config.kdl` includes `cfg/{autostart,keybinds,input,display,
   layout,rules,misc}.kdl`), so each concern has one home.

**micro** completes the keybind argument. It's a *text editor and pseudo-IDE* that
speaks the terminal's own Ctrl grammar — Ctrl+S/C/V/X/Z/O work in the editor exactly
as they do in every other program — so there is **no variation between programs in
keybinds, either.** The same "one thing, one meaning" rule the palette enforces for
color, the keybinds enforce for input: learn the grammar once, and it holds
desktop-wide. That's why micro is `$EDITOR`/`$VISUAL` and not vim: not because vim
is wrong, but because vim's mode dialect is a *ninth color* in a system that just
deleted grays.

**Session bootstrap is one line of fish**: on tty1, `exec niri-session -l`. No display
manager, no login daemon — the shell *is* the session launcher. That's a deliberate
reduction: fewer moving parts to theme, break, or trust.

**User services are minimal**: niri, dbus, pipewire trio, portal stack. Everything
else is spawned on demand by keybind. Nothing autostarts (`autostart.kdl` is
documented-empty — the old noctalia-shell line was removed *because the binary isn't
installed*, i.e. dead config was deleted rather than left to rot).

## 3. The foot standard — the central idea

```
000000  FFFFFF  FF0000  00FF00  0000FF  FFFF00  00FFFF  FF00FF
black   white   red     green   blue    yellow  cyan    magenta
```

**Eight pure VGA primaries on black. No grays, no tints, no ninth color.**
`~/.config/foot/foot.ini` is the source of truth; every other themed file derives from
it, and when they disagree, foot wins.

### The rules (restated in every themed file's header, on purpose)

1. **Color ≈ one role.** A color's meaning is stable across the whole desktop:

   | color | role |
   |---|---|
   | white | structural chrome + plain text |
   | black | surface + every inverted fg |
   | cyan | navigation / orientation ("you are here", jump targets) |
   | yellow | find/match + warning |
   | red | error / cut |
   | green | success / copied |
   | magenta | decoration / demotion |
   | blue | symbolic names, symlinks, committed state |

2. **Focus is solved by inversion, never a new color.** Black↔white swap — the same
   move foot's cursor makes. When fuzzel selects a row, yazi hovers one, btop picks a
   process, zathura opens a completion: all go black-on-white. No hue is spent on
   "this widget has focus", so focused things never compete with semantic colors.

3. **Dimming is italic/magenta, not a 9th color.** No gray exists, so "de-emphasize"
   means *italic magenta* (e.g. micro's line numbers, btop's inactive_fg).

4. **Bends are documented honestly, in-file.** Every place a themed file can't honor
   the rule says so and explains why. E.g. micro's strings spend green (inert positive
   content) while yellow keeps find/match desktop-wide — "a string that reads like a
   search match is a lie."

### Why this works

- **Learn once, read everything.** Yellow is search-match in fuzzel, find in yazi,
  match in zathura, todo/warning in micro and btop. Muscle memory transfers.
- **The palette is the constraint that generates the design.** When there's no gray,
  every "dim this" decision becomes a *decision* (italic? magenta? absence?) instead
  of a default. The old micro scheme spent two off-palette grays; vga8 turned those
  into reasoning.
- **Vanity is bounded.** Eight primaries is what a 16-color ANSI world already gives
  you — the standard is "discipline within a tiny palette," not "make a pretty palette."

### State-collision rule (the subtle one)

When two states can be on screen simultaneously, they may not share a channel.
Yazi's `marker_marked` gets a yellow bg because a marked row coexists with a hovered
row (hover = inversion); btop's followed process gets yellow bg for the same reason
against the selected row (also inversion). States that *exclude* each other can share;
states that *coexist* need distinct hues. This reasoning is written into both files.

## 4. The compositor as part of the standard

niri's layout is themed to match, not just the colors:

- **Animations off. Hot corners off. Borders, shadows, focus-rings off. Gaps 0.
  Corner radius 0.** The desktop is a grid of black rectangles with white content —
  the palette standard applied to geometry, not just ink. The rationale is *time*,
  not just space: every animation is a frame of latency between intent and result,
  and every border/radius/gap is a strip of screen spent on chrome instead of
  content. niri's scroll model already provides motion and the column model already
  says "this is a window" — so the effects are redundancy, and redundancy is what
  the standard deletes.
- **Every app opens filling its column** (`preset-column-widths proportion 1.0`,
  `default-column-width proportion 1.0`): effectively maximized by default. Sizing
  is decided once by the layout, not per window per launch — open app, full space,
  work. Combined with `center-focused-column "never"`, geometry is stable: the eye
  learns *where* things are instead of tracking them.
- `background-color "000000"` with no wallpaper: *wallpaper-less by design* — the
  surface color is the standard's surface color, so even the "empty" pixels obey.
- Tab indicator on, square corners. `insert-hint on` (useful in a keyboard-driven env).
- `focus-follows-mouse` + `workspace-auto-back-and-forth`: pointer and keyboard agree.
- **Emergency escape**: `Mod+Escape` with `allow-inhibiting=false` breaks any
  fullscreen app's keyboard grab. A laptop env should assume misbehaving fullscreen.
- Wayland-native environment variables are set in `misc.kdl` (QT/QT5 to wayland,
  Electron ozone hint auto) so apps don't fall back to X11 paths on their own.
- **Dormant config is honest config**: `display.kdl` still carries DP-1/HDMI-A-1 blocks
  from the desktop era (the machine's only output is eDP-1 @ 1.25 scale, which niri
  handles via fallback), and the commented media/lock binds in `keybinds.kdl` say
  exactly which backend is missing for each. Nothing pretends to work.

## 5. Verify, don't trust — the proof stage

`verify.sh` exists because of two specific lies tools tell:

- **btop silently falls back on an unknown theme name** — "no errors" proves nothing.
- **micro silently ignores unknown color-link names** — same trap.

So verification is *empirical*: run btop and micro under a pty, count emitted SGR
colors, require pure primaries and zero grays. Plus static checks: every hex in every
theme file is one of the 8 primaries, `niri validate` clean, all binaries present.
Exit 0 means "the setup *is* the standard"; anything else says where it stopped being.

This generalizes the env's epistemology: **behavior observed beats documentation
believed.** It's why the micro mechanics notes say "verified via pty, not docs", why
the cmark bridge comment says "re-check it still resolves", and why indent-char's
"paints every space" behavior was pty-confirmed before being themed around.

## 6. Quirks kept as first-class documentation

The README's "Known quirks" section and in-file comments are load-bearing, not
clutter:

- **cmark soname skew**: zathura-pdf-mupdf wants `gfm.13`, the repo ships `.14`.
  Bridged via `~/.local/lib/cmark13` symlinks + guarded `LD_LIBRARY_PATH` in fish,
  *with a deletion condition* ("delete once pacman ships against .14"). A workaround
  with an expiry date and a reason is engineering, not debt.
- **Backlight is root:root 0644** despite the video group → `90-backlight.rules` udev
  rule; the `brightness` script in `~/.local/bin` then talks to sysfs with zero deps.
  No daemon for something that's two file writes.
- **micro `indent-char` paints every space in the file**, so it's set to white
  (= surface): spaces are invisible because spaces are surface.
- **btop `proc_gradient` injects a cyan→magenta ramp** that leaks ~21% of color
  events past the palette — keep it false, because gradients imply a severity ramp
  and a pure-primary palette has no ramp to give.
- **zathura recolors PDFs onto black paper** (recolor-lightcolor → black, keephue for
  figures): the only white on a black desktop is *ink*, never paper.

## 7. Idempotence and reversibility

- `bootstrap.sh` (whole machine: CachyOS no-WM → this env, one command) →
  `install.sh` (dotfiles: symlink, backup originals to `~/.dotfiles-backup/<ts>/`,
  never delete) → `verify.sh` (proof). Each stage re-runnable; flags to skip stages.
- Dotfiles are **symlinked, not copied**: `~/.config/foot/foot.ini` →
  `<repo>/dotfiles/foot/foot.ini`, etc. One source of truth; edit in the repo,
  live everywhere, git tracks it. Every script resolves paths from its own location,
  so a fresh clone installs from any directory.
- CachyOS defaults are sourced *guarded* (`if test -f …`), so the config works on
  non-CachyOS boxes during testing.

## 8. What's deliberately missing

Absences are designed, not overlooked:

- **No display manager, no DE** — niri autostarts from tty1 via fish.
- **No lock screen** (`swaylock` bind commented, named as missing backend), **no media
  keys** (no `playerctl`/MPRIS backend), **no session menu** (noctalia-shell removed as
  inert). Each dead key is documented with the exact binary that would serve it.
- **No wallpaper layer** — removed with noctalia, rule deleted.
- **No systemd user services beyond the audio/portal/session minimum.**

The philosophy: a config should not contain things that *look* configured but do
nothing. Dead keys stay visible as comments with their missing dependency named, so
re-adding a backend is a one-line uncomment, not archaeology.

## 9. Usage snapshot (live at survey time)

- Running: niri session, foot (two instances), Brave (Wayland/ozone), xwayland-satellite,
  portal stack, `pi` (an agent, in a foot pty), systemd-oomd, ananicy-cpp.
- Load ~0.2 on 8 threads with 9.2 GiB available — the env is light; Vega + 1080p +
  scale-1.25 eDP is comfortably driven.
- Workspaces: 1–9 numbered (binds), currently on workspace 2 (niri's default-empty
  second workspace exists).
- Browsers get `ELECTRON_OZONE_PLATFORM_HINT=auto`, so Electron apps self-select
  Wayland instead of drifting to XWayland.

## 10. The one-paragraph summary

This environment treats a desktop as a **small, provable system**: one 8-color palette
with a fixed role grammar, focus by inversion, no grays, honest in-file documentation
of every bend, empirical verification instead of trust, idempotent installation with
symlinks and backups, and absences that are designed and labeled rather than left to
pretend. The hardware (a modest 2018 ThinkPad on rolling Arch) gets the same treatment:
minimal session, zero-daemon brightness, bridges with expiry dates, and a bootstrap
that reproduces the whole thing from a bare CachyOS install in one command.