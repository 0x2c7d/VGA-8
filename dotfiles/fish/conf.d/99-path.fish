# ensure ~/.local/bin is on PATH (brightness, env.fish, and anything else we ship)
# guarded: only sources env.fish when it actually exists (fresh machine, pre-install)
if test -f "$HOME/.local/bin/env.fish"
    source "$HOME/.local/bin/env.fish"
end