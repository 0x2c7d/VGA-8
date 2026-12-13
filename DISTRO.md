# VGA-8

*Full form: **ANSI-VGA-8** — the ANSI terminal contract, the VGA palette, eight colors.*

```
000000  FFFFFF  FF0000  00FF00  0000FF  FFFF00  00FFFF  FF00FF
black   white   red     green   blue    yellow  cyan    magenta
```

**A minimal Wayland environment for people who'd rather understand their machine
than configure it.**

---

## What it is

VGA-8 is a complete desktop environment built on one rule: *eight pure VGA
primaries on black, no grays, no tints, no ninth color.* Every application on
the system — terminal, file manager, editor, launcher, PDF reader, system
monitor — is themed to the same standard, with every color holding exactly one
job everywhere it appears.

It is not a distribution in the political sense. It's a distribution in the
engineering sense: a base system (CachyOS/Arch), a curated set of programs, one
coherent identity, a reproducible one-command install, and a verification gate
that proves the result actually is what it claims to be.

The name is the spec sheet. **ANSI** — the terminal escape-code standard, the
discipline of text as interface. **VGA** — IBM's 1987 display contract, the
palette that was given rather than chosen. **-8** — the count, including the
discipline within it: VGA's 16-color mode has eight "bright" colors, and VGA-8
deletes them, because *bright* adds nothing the standard doesn't already handle.

## The rules

1. **Color ≈ one role, everywhere.** Yellow is find/match and warning. Cyan is
   orientation. Red is error and cut. Green is success. Magenta is demotion.
   White is structure. Black is surface. Learn one app, know them all.
2. **Focus is solved by inversion, never a new color.** Selected means
   black-on-white — the same move the terminal cursor makes. No hue is spent on
   "this widget has focus."
3. **No gray exists.** Dimming is italic or magenta — a decision, not a default.
4. **Bends are documented in-file, honestly.** Every exception says so, with its
   reason, next to the thing it bends.
5. **Prove, don't trust.** Tools that silently ignore settings get run and
   measured. "No errors" proves nothing; emitted colors prove something.

## Performance & low resource usage

VGA-8 is built for the machine you already have — including the one from 2018
that everything else abandoned.

**Measured, not estimated** (on the reference machine: ThinkPad A485, Ryzen 5
PRO 2500U, 10 GiB RAM, NVMe/btrfs):

| metric | value |
|---|---|
| Full session, terminal open | **~700 MB RAM** |
| Idle system load | ~0.2 on 8 threads |
| Available after boot | 9+ GiB of 10 GiB |
| Explicit packages | 185 (of 1014 total) |
| User services | 12 — audio, portals, session. Nothing else |
| Animations | none — off by construction |
| Wallpaper | none — the surface color *is* the standard |
| Display manager | none — the shell starts the session |

**Where the weight goes** — every retained megabyte has a name:

| component | cost | buys |
|---|---|---|
| niri compositor | ~155 MB* | Wayland session, tiling, scaling |
| portal stack | ~110 MB | file dialogs, screenshots, sandboxed apps |
| Xwayland (on demand) | ~100 MB | X11 apps that will never be ported |
| PipeWire + WirePlumber | ~46 MB | one audio stack for everything |
| systemd/NetworkManager/power | ~200 MB | hardware that just works |
| foot + fish (the visible half) | ~100 MB | the actual desktop |

\* mostly GPU buffer mappings — accounting, not appetite.

**What makes it fast is subtraction, not optimization:**

- **No DE.** No shell, no tray, no settings daemon, no search indexer. The
  window manager *is* the desktop.
- **No animations.** Zero compositor effects. Windows appear; they don't slide.
- **No wallpaper.** Black is the surface; the standard's color is the desktop.
- **No daemons for small things.** Brightness is a shell script writing to sysfs.
  Volume is `wpctl` called directly. Two file writes don't need a service.
- **Keyboard-first.** Everything reachable without pointing and clicking. The
  mouse is for text, not for navigation.
- **Portals and Xwayland are on demand.** They start when asked, not at boot.

A traditional desktop spends 1.5–2.5 GB to draw its own panels. VGA-8 spends a
third of that to run a full Wayland session with audio, portals, X11
compatibility, and network management — on hardware a phone would call modest.

**Potato-class, by design.** The floor isn't "stripped until it boots" — it's
"every component kept because it earns its place." The palette costs nothing to
paint, the geometry costs nothing to composite, and the base carries the
compatibility so the environment doesn't have to.

## Responsiveness as design

The palette governs ink. The compositor settings govern *time* — and the rule is
the same: nothing stays that can't justify itself.

- **Animations off.** Every animation is a frame of latency between intent and
  result. Switch a workspace and the window should simply *be there*. niri's
  scrollable model already provides motion; animating on top of it is decoration
  that costs time — and on modest hardware, time is the scarce resource.
- **Gaps 0, borders off, shadows off, focus-ring off, corner radius 0.** Chrome
  spends pixels; content earns them. The column model already tells you what is
  a window — borders and radii are redundancy, and every one of them is a strip
  of screen that could have been legible text.
- **Every app opens filling its column** (`preset-column-widths proportion 1.0`,
  `default-column-width proportion 1.0`). Tiling already provides the structure,
  so sizing is decided once — by the layout — not per window, per launch. Open
  app → full space → work. No resize ceremony, no wasted margin, and tabbed
  display (Mod+W) makes each column a full-screen tab of the same space.
- **`center-focused-column "never"`.** Stable geometry: the focused column never
  slides under you, so the eye learns *where* things are instead of tracking
  them. Predictability over flourish.
- **Hot corners off.** No accidental triggers, no surprise overlays.

The result is a desktop where the only motion is *yours* — scrolling, typing,
switching — and every input reaches its target without a compositor effect, a
daemon round-trip, or an X11 translation layer in between. Brightness is two
file writes. Volume is `wpctl` called directly. The interface is invisible;
latency is the only decoration the system pays for, and it pays none.

## The stack

```
niri 26.04    scrollable-tiling Wayland compositor (the WM)
foot          terminal — source of truth for the palette
fish          shell; starts the session on tty1, no display manager
fuzzel        Wayland launcher
micro         editor ($EDITOR / $VISUAL) — terminal Ctrl grammar, no mode dialect
yazi          file manager
zathura       PDF reader, recolored onto black paper
btop          system monitor
PipeWire      audio; wpctl for volume
Brave         browser, native Wayland (ozone)
```

**Why these picks:** niri because it's keyboard-first by construction, gives an
*infinite workspace within a single screen* (the scrollable column model — a small
panel gets unbounded depth without needing more of it), and is the leaner, more
understandable path to the same responsiveness as Hyprland on modest hardware.
micro because it's a text editor *and* pseudo-IDE that speaks the terminal's own
Ctrl grammar — so keybinds don't vary between programs, either. The palette's
"one color, one role" rule, applied to input: **one grammar, no dialects.**

## Reproducibility

- **One command** from a bare CachyOS install: `./bootstrap.sh` → whole
  environment, idempotent, re-runnable.
- **Symlinks, not copies.** One source of truth; edit in the repo, live
  everywhere, git-tracked.
- **Backups, never deletion.** Originals move to a timestamped folder.
- **verify.sh is the release gate.** Binaries present, config valid, every hex
  in every theme file is one of the eight primaries, and btop/micro are run
  under a pty with their emitted colors counted. Exit 0 means the system *is*
  the standard. Anything else says where it stopped being.

## Honest absences

What's missing is designed and labeled, not overlooked:

- **No lock screen, no media keys, no session menu** — each dead key names the
  one binary that would serve it, commented in place.
- **Dead config is deleted**, not left to pretend.
- **Every workaround carries its expiry condition** (the cmark soname bridge
  says when to delete it).

A config should never contain a thing that looks configured but does nothing.

## Requirements

- x86-64, Arch-based base (CachyOS expected)
- GPU with Wayland/compositor support (software rendering runs, slowly)
- ~1 GB RAM minimum; ~700 MB is the measured working session
- A keyboard you're willing to learn nine shortcuts on

## One line

> **VGA-8 — the ANSI terminal contract, on black. Eight primaries. No grays.
> No ninth. No brights. No pretense.**