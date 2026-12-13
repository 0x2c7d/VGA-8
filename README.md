# VGA-8

**ANSI-VGA-8 — the ANSI terminal contract, on black.**

```
000000  FFFFFF  FF0000  00FF00  0000FF  FFFF00  00FFFF  FF00FF
black   white   red     green   blue    yellow  cyan    magenta
```

Eight pure VGA primaries on black. **No grays. No tints. No ninth color. No brights.**

A complete minimal Wayland desktop environment built on one rule: *every app on the
system is themed to the same standard, and every color holds exactly one job everywhere
it appears.* Not a distribution in the political sense — a distribution in the
engineering sense: a base system, a curated stack, one coherent identity, a one-command
install, and a verification gate that proves the result actually is what it claims to be.

Reference machine: ThinkPad A485 (Ryzen 5 PRO 2500U, 10 GiB RAM) — full session in
**~700 MB RAM**, idle load ~0.2. Potato-class by design: every retained megabyte has
a name.

---

## The rules

1. **Color ≈ one role, everywhere.** Yellow is find/match and warning. Cyan is
   orientation. Red is error and cut. Green is success. Magenta is demotion.
   White is structure. Black is surface. Learn one app, know them all.
2. **Focus is solved by inversion, never a new color.** Selected means black-on-white —
   the same move the terminal cursor makes. No hue is spent on "this widget has focus."
3. **No gray exists.** Dimming is italic or magenta — a decision, not a default.
4. **Bends are documented in-file, honestly.** Every exception says so, with its reason,
   next to the thing it bends.
5. **Prove, don't trust.** Tools that silently ignore settings (btop falls back on an
   unknown theme; micro ignores unknown color-link names) get run and measured.
   "No errors" proves nothing; emitted colors prove something.

`dotfiles/foot/foot.ini` is the source of truth. If a themed file and foot disagree,
foot wins.

## The stack

```
niri 26.04    scrollable-tiling Wayland compositor (the WM — keyboard-first by construction)
foot          terminal — source of truth for the palette
fish          shell; starts the session on tty1, no display manager
fuzzel        Wayland launcher
micro         editor ($EDITOR / $VISUAL) — terminal Ctrl grammar, no mode dialect
yazi          file manager (cwd-preserving `y` wrapper in fish)
zathura       PDF reader, recolored onto black paper
btop          system monitor, vga8.theme (pty-verified)
PipeWire      audio; wpctl for volume
Brave         browser, native Wayland (ozone)
```

## Install

From a vanilla CachyOS install (no WM, no DE), logged in as your user with sudo:

```sh
git clone https://github.com/0x2c7d/VGA-8
cd VGA-8
./bootstrap.sh
```

That one script does everything — packages, dotfiles, system fixes, verification:

| stage | does |
|---|---|
| 1 checks | Arch-based distro, sudo, network |
| 2 packages | one `pacman -S --needed` line |
| 3 dotfiles | symlink into place (idempotent; originals backed up to `~/.dotfiles-backup/`, never deleted) |
| 4 system | backlight udev rule, cmark bridge for zathura-pdf-mupdf (only if actually broken), fish as login shell |
| 5 verify | the proof stage, below |

Then log out/in — **niri autostarts on tty1** (fish execs `niri-session`).

Re-run `./bootstrap.sh` any time. Flags:

| flag | does |
|---|---|
| `--skip-packages` | configs + system only (packages already there) |
| `--skip-system` | no sudo steps (udev, chsh) |
| `--no-verify` | skip the proof stage |

`./install.sh` alone re-links dotfiles from a fresh clone any time; every script
resolves paths from its own location, so clone anywhere and it works. `--dry-run`
shows what would happen.

## Verify, don't trust

```sh
./verify.sh
```

Verification is empirical:

- **repo integrity** — a fresh clone is checked file-by-file before anything else
- **binaries present**, `niri validate` clean
- **every hex in every theme file** is one of the 8 primaries (comments are exempt —
  a documented bend is history, not emitted color)
- **btop and micro run under a pty** and their emitted SGR colors are counted:
  must be pure primaries, zero grays

Exit 0 means the setup *is* the standard. Anything else says where it stopped being.

## What's inside

```
bootstrap.sh          one command: vanilla CachyOS → this environment
install.sh            dotfiles: symlink, idempotent, backups originals
verify.sh             proof stage: pty color counts + palette purity + niri validate
dotfiles/
  foot/               foot.ini — the palette itself
  btop/               btop.conf + themes/vga8.theme (pty-verified)
  micro/              vga8 colorscheme + settings
  yazi/               theme.toml + yazi.toml
  zathura/            zathurarc (PDFs recolored onto black paper)
  fuzzel/             fuzzel.ini
  niri/               config.kdl + cfg/ (modular keybinds/input/display/layout/rules/misc)
  fish/               config.fish (niri autostart on tty1, micro editor, cmark bridge)
  bin/                brightness (sysfs, no deps), env.fish (PATH)
system/
  90-backlight.rules  udev rule — /sys brightness is root:root 0644 without it
DESIGN.md             why it looks like this — the ideas, from a live survey
DISTRO.md             the VGA-8 identity, long form
MoreDetails.md        design philosophy — the modern UNIX workstation essay
```

## Deliberate absences

What's missing is designed and labeled, not overlooked:

- **No display manager, no DE** — the shell *is* the session launcher
- **No animations, borders, gaps, wallpaper** — geometry obeys the same discipline as ink
- **No lock screen, no media keys, no session menu** — each dead keybind stays commented
  in place, naming the one binary that would serve it
- **Dead config is deleted, not left to pretend.** Every workaround carries its expiry
  condition (the cmark soname bridge says when to delete it)

## Known quirks (kept in-file, learned the hard way)

- **micro `indent-char` paints every space in the file** — keep it surface-colored
- **btop `proc_gradient = true` leaks a color ramp past the palette** — keep it false
- **zathura 2026**: use `default-bg`/`default-fg`, not `background`/`foreground`
- **backlight is root:root 0644** despite the video group — that's the udev rule

## Requirements

- x86-64, Arch-based base (CachyOS expected)
- GPU with Wayland/compositor support (software rendering runs, slowly)
- ~1 GB RAM minimum; ~700 MB is the measured working session
- A keyboard you're willing to learn nine shortcuts on

---

> **VGA-8 — eight primaries. No grays. No ninth. No brights. No pretense.**