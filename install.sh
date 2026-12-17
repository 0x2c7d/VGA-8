#!/usr/bin/env bash
# install.sh — link VGA-8 dotfiles into place. idempotent, re-runnable.
#
# called by bootstrap.sh after the package stage; also fine to run standalone
# from a fresh clone: every path resolves relative to this script's own
# location ($REPO), never a hardcoded home — clone anywhere, run anywhere.
#
# strategy: symlink, never copy. the repo IS the source of truth — edit a file,
# commit, push, done. existing non-repo files are moved to ~/.dotfiles-backup/
# (never deleted) before linking.
#
# usage:  ./install.sh [--dry-run]
set -euo pipefail

REPO="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DOTFILES="$REPO/dotfiles"
BACKUP="$HOME/.dotfiles-backup/$(date +%Y%m%d-%H%M%S)-install"
# DRY is a flag, not a value — never set it to a word a command might share
# a name with (`yes` hangs forever when $DRY expands to it: bash ran /usr/bin/yes).
DRY=""
if [ "${1:-}" = "--dry-run" ]; then DRY=1; fi

# map: <repo subdir>:<file within it>  →  <target path under $HOME>
# note: btop and micro link at the *directory* level only for their static parts;
#       runtime dirs (btop/logs, micro/backups, micro/buffers) stay real.
LINKS=(
    "foot:foot.ini:.config/foot/foot.ini"
    "btop:btop.conf:.config/btop/btop.conf"
    "btop:themes:.config/btop/themes"
    "micro:settings.json:.config/micro/settings.json"
    "micro:colorschemes:.config/micro/colorschemes"
    "yazi:theme.toml:.config/yazi/theme.toml"
    "yazi:yazi.toml:.config/yazi/yazi.toml"
    "zathura:zathurarc:.config/zathura/zathurarc"
    "chawan:config.toml:.config/chawan/config.toml"
    "fuzzel:fuzzel.ini:.config/fuzzel/fuzzel.ini"
    "mime:mimeapps.list:.config/mimeapps.list"
    "bin:xdg-terminal-exec:.local/bin/xdg-terminal-exec"
    "niri:config.kdl:.config/niri/config.kdl"
    "niri:cfg:.config/niri/cfg"
    "fish:config.fish:.config/fish/config.fish"
    "fish:conf.d:.config/fish/conf.d"
    "bin:brightness:.local/bin/brightness"
    "bin:env.fish:.local/bin/env.fish"
)

link_one() {  # $1 = repo-relative source, $2 = target under $HOME
    local src="$DOTFILES/$1" dst="$HOME/$2"
    if [ -z "$DRY" ]; then mkdir -p "$(dirname "$dst")"; fi

    if [ -L "$dst" ]; then
        local cur; cur="$(readlink -f "$dst" 2>/dev/null || true)"
        if [ "$cur" = "$(readlink -f "$src")" ]; then
            echo "  ok       $2 (already linked)"
            return
        fi
        echo "  relink   $2"
        if [ -z "$DRY" ]; then ln -sfn "$src" "$dst"; fi
        return
    fi

    if [ -e "$dst" ]; then
        if [ -n "$DRY" ]; then
            echo "  would-backup $2 → $BACKUP"
            echo "  would-link   $2 → $src"
            return
        fi
        mkdir -p "$BACKUP"
        echo "  backup     $2 → $BACKUP/"
        mv "$dst" "$BACKUP/"
    fi
    # link runs in BOTH cases — backup then link, never backup OR link
    echo "  link       $2 → $src"
    if [ -z "$DRY" ]; then ln -sfn "$src" "$dst"; fi
}

echo "VGA-8 install"
echo "repo: $REPO"
if [ -n "$DRY" ]; then echo "(dry run — nothing touched)"; fi
echo

for entry in "${LINKS[@]}"; do
    IFS=: read -r sub rel target <<< "$entry"
    link_one "$sub/$rel" "$target"
done

# runtime dirs micro expects (not linked, just present)
if [ -z "$DRY" ]; then mkdir -p "$HOME/.config/micro/backups" "$HOME/.config/micro/buffers"; fi

echo
echo "done."
echo "next: bootstrap stage 4 (udev rules) if you haven't, then log out/in and check:"
echo "  niri validate && brightness get && btop (7 colors, no grays)"