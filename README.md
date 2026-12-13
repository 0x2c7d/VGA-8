# VGA-8

**ANSI-VGA-8**

```
000000  FFFFFF  FF0000  00FF00  0000FF  FFFF00  00FFFF  FF00FF
black   white   red     green   blue    yellow  cyan    magenta
```

Eight pure VGA primaries on black. **No grays. No tints. No ninth color. No brights.**

A complete minimal Wayland desktop environment built on one rule: *every app on the
system is themed to the same standard, and every color holds exactly one job everywhere
it appears — same keybinds everywhere possible.

Reference machine: ThinkPad A485 (Ryzen 5 PRO 2500U, 10 GiB RAM) — full session in
**~700 MB RAM**, idle load ~0.2.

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
pcmanfm/xarchiver/keepassxc   conventional GUI ops: files, archives, passwords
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


## Requirements

- x86-64, Arch-based base (CachyOS expected)
- GPU with Wayland/compositor support (software rendering runs, slowly)
- ~1 GB RAM minimum; ~700 MB is the measured working session
- A keyboard you're willing to learn nine shortcuts on

---

> **VGA-8 by 0x2c7d**
