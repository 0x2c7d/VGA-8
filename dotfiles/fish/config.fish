# CachyOS fish defaults (aliases, autosuggestions, etc.) — shipped with CachyOS;
# guarded so the config also works on non-CachyOS boxes during testing.
if test -f /usr/share/cachyos-fish-config/cachyos-config.fish
    source /usr/share/cachyos-fish-config/cachyos-config.fish
end

# overwrite greeting
# potentially disabling fastfetch
#function fish_greeting
#    # smth smth
#end

# ensure ~/.local/bin is on PATH (brightness, env.fish wrappers)
fish_add_path "$HOME/.local/bin"

# ---- Environment for Wayland and portals (must be set BEFORE niri starts) ----
# set -gx WAYLAND_DISPLAY wayland-1
# set -gx DISPLAY :0
# set -gx GTK_THEME Adwaita:dark

# Start niri automatically on tty1
if test (tty) = /dev/tty1
    exec niri-session -l
end

function y
    set tmp (mktemp -t "yazi-cwd.XXXXXX")
    command yazi $argv --cwd-file="$tmp"
    if read -z cwd <"$tmp"; and [ "$cwd" != "$PWD" ]; and test -d "$cwd"
        builtin cd -- "$cwd"
    end
    command rm -f -- "$tmp"
end

set -x EDITOR micro
set -x VISUAL micro

# ---- zathura-pdf-mupdf ABI skew ----
# the installed plugin (2026.07.18-9.1) links libcmark-gfm.so.0.29.0.gfm.13, but
# cmark-gfm on this box is 0.29.0.gfm.14, so the plugin failed to load and zathura
# could not open a single PDF. these symlinks bridge the soname until a rebuilt
# plugin lands in the repos. delete ~/.local/lib/cmark13 once
# `sudo pacman -Syu zathura-pdf-mupdf` ships against .14 — and re-check it still
# resolves, since a soname bump is technically an ABI break, not a patch.
set -l cmark13 $HOME/.local/lib/cmark13
if test -d $cmark13
    if not contains $cmark13 $LD_LIBRARY_PATH
        set -gx LD_LIBRARY_PATH $cmark13 $LD_LIBRARY_PATH
    end
end
