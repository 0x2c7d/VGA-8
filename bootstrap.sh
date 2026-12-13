#!/usr/bin/env bash
# bootstrap.sh — CachyOS (no WM) → VGA-8 in one command.
#
# assumed starting point: a vanilla CachyOS install, logged in as a normal user
# with sudo, network up. no WM, no DE — clone this repo, run this one script.
#
#   git clone <url> && cd VGA-8 && ./bootstrap.sh
#
# the script brings the rest.
#
# stages (each idempotent, re-runnable):
#   1  checks      — arch-based distro, sudo, network, user
#   2  packages    — one pacman -S --needed line
#   3  dotfiles    — install.sh (symlink, backup, no copies)
#   4  system      — backlight udev rule, zathura-pdf-mupdf cmark bridge (conditional),
#                    fish as login shell
#   5  verify      — binaries present, niri validate, palette purity, pty color check
#
# usage:
#   ./bootstrap.sh                    # everything
#   ./bootstrap.sh --skip-packages    # configs only (packages already there)
#   ./bootstrap.sh --skip-system      # no sudo steps (udev/chsh)
#   ./bootstrap.sh --no-verify        # skip the proof stage
set -euo pipefail

REPO="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
SKIP_PACKAGES=0; SKIP_SYSTEM=0; DO_VERIFY=1
for arg in "$@"; do
    case "$arg" in
        --skip-packages) SKIP_PACKAGES=1 ;;
        --skip-system)   SKIP_SYSTEM=1 ;;
        --no-verify)     DO_VERIFY=0 ;;
        *) echo "unknown flag: $arg" >&2; exit 2 ;;
    esac
done

# ─── stage 1: checks ───────────────────────────────────────────────────────────
echo "── stage 1/5: checks"
[ -f /etc/arch-release ] || { echo "not Arch-based (/etc/arch-release missing) — CachyOS expected" >&2; exit 1; }
grep -qi cachy /etc/os-release /etc/lsb-release 2>/dev/null || \
    echo "  warn: not obviously CachyOS (os-release has no 'cachy') — continuing anyway"
[ "$(id -u)" = 0 ] && { echo "run as your normal user, not root (sudo is used per-step)" >&2; exit 1; }
id -nG | grep -qw sudo || echo "  warn: user not in 'sudo' group — system stage may fail"
ping -c1 -W2 archlinux.org &>/dev/null || echo "  warn: no network? pacman stage will fail"
echo "  ok: $(. /etc/os-release && echo "$PRETTY_NAME"), user=$USER"

# ─── stage 2: packages ─────────────────────────────────────────────────────────
if [ "$SKIP_PACKAGES" = 0 ]; then
    echo "── stage 2/5: packages"
    # niri        = WM      foot          = terminal (source of the palette standard)
    # btop        = system monitor       yazi = file manager (terminal workflow)
    # zathura(+pdf-mupdf) = PDF viewer   micro = editor (EDITOR=VISUAL=micro)
    # fish        = shell                fuzzel = launcher
    # pcmanfm     = conventional GUI file manager (downloads, previews, drag-and-drop)
    # xarchiver   = GUI archive ops      keepassxc = password manager
    # brave-origin-bin = browser, native Wayland (ozone hints set in niri misc)
    # pipewire/wireplumber/pipewire-pulse = audio (wpctl)
    # xdg-desktop-portal-gtk = portals (screenshots, file dialogs)
    # vimix-cursors = cursor theme referenced by niri display.kdl
    # wl-clipboard = wl-copy/wl-paste    brightness = sysfs script in ~/.local/bin
    # xwayland-satellite = X11 app support without a full X org
    PKGS="niri foot btop zathura zathura-pdf-mupdf yazi micro fish fuzzel \
pcmanfm xarchiver keepassxc brave-origin-bin \
pipewire pipewire-alsa pipewire-pulse wireplumber xwayland-satellite \
xdg-desktop-portal-gtk vimix-cursors wl-clipboard \
git curl cachyos-fish-config"
    sudo pacman -S --needed --noconfirm $PKGS
else
    echo "── stage 2/5: packages (skipped)"
fi

# ─── stage 3: dotfiles ─────────────────────────────────────────────────────────
echo "── stage 3/5: dotfiles"
"$REPO/install.sh"

# ─── stage 4: system fixes ─────────────────────────────────────────────────────
if [ "$SKIP_SYSTEM" = 0 ]; then
    echo "── stage 4/5: system fixes"

    # backlight udev rule — /sys brightness is root:root 0644 by default, writes denied.
    # the udev rule chowns writes to the `video` group, so the user must be in it.
    if ! id -nG | grep -qw video; then
        echo "  group: adding $USER to video (takes effect at next login)"
        sudo usermod -aG video "$USER"
    fi
    # test as the user, not as root — root bypasses permission checks, so
    # `sudo test -w` is always true and the udev rule would never install.
    if [ -w /sys/class/backlight/*/brightness ]; then
        echo "  ok: backlight already writable, udev rule not needed"
    else
        echo "  install: /etc/udev/rules.d/90-backlight.rules"
        sudo install -m 0644 "$REPO/system/90-backlight.rules" /etc/udev/rules.d/90-backlight.rules
        sudo udevadm control --reload
        sudo udevadm trigger --subsystem-match=backlight
    fi

    # zathura-pdf-mupdf cmark ABI bridge — only if actually broken.
    # the plugin links libcmark-gfm.so.0.29.0.gfm.13; newer cmark-gfm ships .14.
    # soname bump = ABI break, so re-check rather than trusting the version.
    PLUGIN=$(pacman -QL zathura-pdf-mupdf 2>/dev/null | grep -E '\.so$' | head -1 || true)
    if [ -n "$PLUGIN" ]; then
        NEEDED=$(objdump -p "$PLUGIN" 2>/dev/null | awk '/NEEDED.*cmark-gfm\.so/ {print $2}' | head -1)
        if [ -n "$NEEDED" ] && ! ldconfig -p | grep -q "$NEEDED"; then
            ACTUAL=$(ls /usr/lib/libcmark-gfm.so.0.29.0.gfm.* 2>/dev/null | sort -V | tail -1)
            if [ -n "$ACTUAL" ]; then
                echo "  cmark bridge: plugin wants $NEEDED, system has $(basename "$ACTUAL")"
                mkdir -p "$HOME/.local/lib/cmark13"
                ln -sfn "$ACTUAL" "$HOME/.local/lib/cmark13/$NEEDED"
                ln -sfn "${ACTUAL/extensions/extensions}" "$HOME/.local/lib/cmark13/${NEEDED/extensions/extensions}" 2>/dev/null || true
                echo "  bridged in ~/.local/lib/cmark13 (fish config adds it to LD_LIBRARY_PATH)."
                echo "  permanent fix: sudo pacman -Syu zathura-pdf-mupdf, then delete the dir."
            fi
        else
            echo "  ok: zathura-pdf-mupdf cmark deps resolve"
        fi
    fi

    # fish as login shell
    if [ "$(getent passwd "$USER" | cut -d: -f7)" != "$(command -v fish)" ]; then
        echo "  chsh: setting fish as login shell"
        chsh -s "$(command -v fish)" || sudo chsh -s "$(command -v fish)" "$USER"
    else
        echo "  ok: login shell already fish"
    fi
else
    echo "── stage 4/5: system fixes (skipped)"
fi

# ─── stage 5: verify ───────────────────────────────────────────────────────────
if [ "$DO_VERIFY" = 1 ]; then
    echo "── stage 5/5: verify"
    "$REPO/verify.sh" || echo "  ↑ verify reported problems — see above"
else
    echo "── stage 5/5: verify (skipped)"
fi

echo
echo "bootstrap complete. log out and back in — niri autostarts on tty1."
echo "if a config looks wrong: ~/.dotfiles-backup/ has the originals."