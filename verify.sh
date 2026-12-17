#!/usr/bin/env bash
# verify.sh — prove the setup is actually the VGA-8 standard, don't just trust it.
#
# called last by bootstrap.sh; runs fine standalone from a fresh clone.
#
# lessons baked in:
#   - btop silently falls back on an unknown theme name. "no errors" proves nothing.
#   - micro ignores unknown color-link names silently. same trap.
# so: every app gets a pty run and its emitted SGR colors are counted.
# plus static checks: repo intact, binaries present, niri valid, every hex in
# every theme file is one of the 8 VGA primaries (no grays, no tints).
set -uo pipefail

REPO="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DOTFILES="$REPO/dotfiles"
FAIL=0

ok()   { echo "  ✓ $1"; }
bad()  { echo "  ✗ $1"; FAIL=1; }
warn() { echo "  ~ $1"; }

# ── 0. repo integrity — a fresh clone must be complete before anything else ────
echo "── verify: repo"
MISSING=""
for f in \
    dotfiles/foot/foot.ini \
    dotfiles/btop/btop.conf dotfiles/btop/themes/vga8.theme \
    dotfiles/micro/settings.json dotfiles/micro/colorschemes/vga8.micro \
    dotfiles/yazi/theme.toml dotfiles/yazi/yazi.toml \
    dotfiles/zathura/zathurarc \
    dotfiles/chawan/config.toml \
    dotfiles/fuzzel/fuzzel.ini \
    dotfiles/mime/mimeapps.list dotfiles/bin/xdg-terminal-exec \
    dotfiles/niri/config.kdl dotfiles/niri/cfg/keybinds.kdl \
    dotfiles/fish/config.fish dotfiles/fish/conf.d/99-path.fish \
    dotfiles/bin/brightness dotfiles/bin/env.fish \
    system/90-backlight.rules \
    install.sh bootstrap.sh verify.sh; do
    [ -f "$REPO/$f" ] || MISSING="$MISSING $f"
done
if [ -z "$MISSING" ]; then
    ok "repo complete (all expected files present)"
else
    bad "repo incomplete →$MISSING"
fi
# foot.ini is the source of truth — if it's missing, everything below is meaningless
if [ -f "$DOTFILES/foot/foot.ini" ]; then
    ok "foot.ini (source of truth) present"
else
    bad "foot.ini missing — palette undefined, purity checks meaningless"
fi

# ── 1. binaries ────────────────────────────────────────────────────────────────
echo "── verify: binaries"
for bin in niri foot btop zathura yazi micro fish fuzzel wpctl wl-copy wl-paste brightness xdg-terminal-exec cha; do
    if command -v "$bin" &>/dev/null; then ok "$bin"; else bad "$bin missing"; fi
done

# ── 1.5 system defaults — the VGA-8 apps must BE the defaults, not just installed ──
echo "── verify: defaults"
if command -v xdg-mime &>/dev/null; then
    check_default() {  # $1 = mime, $2 = expected desktop file
        local got; got="$(xdg-mime query default "$1" 2>/dev/null)"
        if [ "$got" = "$2" ]; then ok "$1 → $got"; else bad "$1 → '$got' (want $2)"; fi
    }
    check_default text/plain micro.desktop
    check_default application/json micro.desktop
    check_default application/pdf org.pwmt.zathura-pdf-mupdf.desktop
    check_default inode/directory pcmanfm.desktop
    check_default x-scheme-handler/https brave-origin.desktop
else
    warn "xdg-mime not found — defaults unchecked"
fi

# ── 2. niri config ─────────────────────────────────────────────────────────────
echo "── verify: niri"
if command -v niri &>/dev/null; then
    if (cd "$HOME" && niri validate &>/tmp/niri-validate.out); then
        ok "niri validate clean"
    else
        bad "niri validate:"; sed 's/^/      /' /tmp/niri-validate.out | tail -5
    fi
else
    warn "niri not installed, skipped"
fi

# ── 3. static palette purity ───────────────────────────────────────────────────
echo "── verify: static palette purity"
python3 - "$DOTFILES" <<'PYEOF'
import re, sys, pathlib
root = pathlib.Path(sys.argv[1])
PAL = {"000000","ffffff","ff0000","00ff00","0000ff","ffff00","00ffff","ff00ff"}
NAMES = {"black","white","red","green","blue","yellow","cyan","magenta","default"}
fail = 0

def strip_comment(line):
    """cut at a '#' that isn't introducing a hex value.
    a '#' counts as value-introducing only when directly preceded by = " or :
    (btop uses "#rrggbb"; foot/zathura/fuzzel use bare hex). everything else
    starting with '#' is a comment — bends documented in prose ("the old scheme
    spent #808080") are history, not emitted color, and must not fail the gate."""
    for i, ch in enumerate(line):
        if ch == "#":
            prev = line[i-1] if i > 0 else ""
            if prev not in '="\'::':
                return line[:i]
    return line

def check_hex(path, pat=r"#?([0-9a-fA-F]{6})"):
    global fail
    bad = []
    for i, line in enumerate(path.read_text().splitlines(), 1):
        for m in re.finditer(pat, strip_comment(line)):
            h = m.group(1).lower()
            if len(h) == 8: h = h[:6]          # fuzzel RRGGBBAA
            if h not in PAL:
                bad.append(f"{path.name}:{i}: #{h}")
    if bad:
        print(f"  \u2717 {path.name}: off-palette → {', '.join(bad[:5])}")
        fail = 1
    else:
        print(f"  \u2713 {path.name}: all colors in palette")

check_hex(root/"foot/foot.ini")
check_hex(root/"btop/themes/vga8.theme")
check_hex(root/"micro/colorschemes/vga8.micro")
check_hex(root/"zathura/zathurarc")
check_hex(root/"chawan/config.toml")
check_hex(root/"fuzzel/fuzzel.ini")

# yazi uses named colors, not hex
yazi = root/"yazi/theme.toml"
bad = set()
for m in re.finditer(r'(?:fg|bg|fg_blue|bg_magenta)?\s*=\s*"?([a-z_]+)"?', yazi.read_text()):
    pass
for line in yazi.read_text().splitlines():
    if line.strip().startswith("#"): continue
    for m in re.finditer(r'"([a-z_]+)"', line):
        c = m.group(1)
        if c not in NAMES and "_" not in c and c.isalpha():
            pass
# simpler: only fg=/bg= assignments matter
for i, line in enumerate(yazi.read_text().splitlines(), 1):
    if line.strip().startswith("#"): continue
    for m in re.finditer(r'\b(?:fg|bg)\s*=\s*"?([a-z_]+)"?', line):
        if m.group(1) not in NAMES:
            print(f"  \u2717 theme.toml:{i}: non-standard color name '{m.group(1)}'")
            fail = 1
if not fail:
    print("  \u2713 theme.toml: all fg/bg are standard names")
sys.exit(fail)
PYEOF
[ $? -eq 0 ] || FAIL=1

# ── 4. pty color check: btop + micro ──────────────────────────────────────────
echo "── verify: pty color emission"
python3 - <<'PYEOF'
import pty, os, re, sys, time, select, signal, tempfile

PAL = {(0,0,0),(255,255,255),(255,0,0),(0,255,0),(0,0,255),(255,255,0),(0,255,255),(255,0,255)}
# ordered tuple, not a set — indexed by ANSI code mod 8. foot maps all of
# 0-15 onto these 8 primaries (regular + bright), so bright codes reduce too.
ANSI16 = ((0,0,0),(255,0,0),(0,255,0),(255,255,0),(0,0,255),(255,0,255),(0,255,255),(255,255,255))
fail = 0

def run_pty(cmd, env=None, wait=3.0, keys=b""):
    pid, fd = pty.fork()
    if pid == 0:
        e = dict(os.environ); e["TERM"] = "xterm-256color"
        if env: e.update(env)
        os.execvpe(cmd[0], cmd, e)
    data = b""
    t0 = time.time()
    while time.time() - t0 < wait:
        r, _, _ = select.select([fd], [], [], 0.2)
        if r:
            try:
                chunk = os.read(fd, 65536)
                if not chunk: break
                data += chunk
            except OSError: break
    if keys:
        os.write(fd, keys)
        time.sleep(0.5)
    try:
        os.write(fd, b"q")   # btop quit
        time.sleep(0.3)
        os.kill(pid, signal.SIGTERM)
    except OSError: pass
    try: os.waitpid(pid, 0)
    except ChildProcessError: pass
    return data.decode("utf-8", errors="replace")

def resolve256(idx):
    """xterm-256 index -> the RGB a compliant terminal would actually emit."""
    if idx < 16:
        return ANSI16[idx % 8]               # system palette; foot maps it to primaries
    if idx < 232:
        n = idx - 16
        return ((n // 36) % 6 * 51, (n // 6) % 6 * 51, n % 6 * 51)
    v = 8 + 10 * (idx - 232)                 # 24-step gray ramp — never a primary
    return (v, v, v)

def sgr_colors(text):
    colors = set()
    for m in re.finditer(r"\x1b\[([0-9;]*)m", text):
        params = m.group(1).split(";")
        i = 0
        while i < len(params):
            p = params[i]
            if p.isdigit() and p in ("38", "48") and i+2 < len(params) and params[i+1] == "5" and params[i+2].isdigit():
                idx = int(params[i+2]); colors.add(resolve256(idx)); i += 3; continue
            if p.isdigit() and p in ("38", "48") and i+4 < len(params) and params[i+1] == "2" \
                    and all(params[i+k].isdigit() for k in (2,3,4)):
                colors.add(tuple(int(params[i+k]) for k in (2,3,4))); i += 5; continue
            # NOTE: order matters — bright codes 90-97/100-107 live INSIDE 16-231,
            # so they must be resolved as ANSI16 (n%8) first, or they get tagged as
            # cube colors and never palette-checked.
            if p.isdigit() and (30 <= int(p) <= 37 or 40 <= int(p) <= 47 or 90 <= int(p) <= 97 or 100 <= int(p) <= 107):
                n = int(p) % 10   # 30-37/40-47/90-97/100-107 all reduce to palette 0-7
                colors.add(ANSI16[n]); i += 1; continue
            # bare 39/49/58/59 = "back to terminal default fg/bg" — not a color choice.
            # left unparsed they land in the 16..231 branch below and resolve256(39)
            # invents cube color (0,153,255) — caught on chawan's link reset (2026-12-17).
            if p.isdigit() and int(p) in (39, 49, 58, 59):
                i += 1; continue
            if p.isdigit() and 16 <= int(p) <= 231:
                colors.add(resolve256(int(p))); i += 1; continue
            i += 1
    return colors

def report(name, colors):
    global fail
    if not colors:
        # "no colors emitted" means the app ignored its config and drew plain text —
        # exactly the silent-fallback lie verify.sh exists to catch. not a pass.
        print(f"  \u2717 {name}: emitted NO colors at all — theme ignored?")
        fail = 1
        return
    rgb = {c for c in colors if isinstance(c, tuple) and len(c) == 3 and all(isinstance(x,int) for x in c)}
    off = [c for c in rgb if c not in PAL]
    gray = [c for c in rgb if c[0]==c[1]==c[2] and c not in {(0,0,0),(255,255,255)}]
    if off or gray:
        print(f"  \u2717 {name}: {len(rgb)} unique rgb, off-palette={sorted(off)[:4]}, grays={sorted(gray)[:4]}")
        fail = 1
    else:
        print(f"  \u2713 {name}: {len(rgb)} unique colors, all pure primaries, 0 grays")

# btop with our theme
out = run_pty(["btop"], wait=3.0)
report("btop (vga8 theme)", sgr_colors(out))

# micro on a temp file
with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as f:
    f.write("def hello():  # comment\n    return 'x'  # string\n")
    tmp = f.name
out = run_pty(["micro", tmp], wait=2.0, keys=b"\x11")  # ctrl-q quits micro
report("micro (vga8)", sgr_colors(out))
os.unlink(tmp)

# chawan (cha) rendering a test page: body text + the cyan-link user style.
# cha quits on q (close buffer -> exit when last buffer closes).
with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
    f.write("<html><body><h1>hello</h1><p>body text <a href='#x'>a link</a></p></body></html>")
    tmp = f.name
out = run_pty(["cha", tmp], wait=2.5, keys=b"q")
report("chawan (vga8)", sgr_colors(out))
os.unlink(tmp)
sys.exit(fail)
PYEOF
[ $? -eq 0 ] || FAIL=1

echo
if [ "$FAIL" = 0 ]; then
    echo "VERIFY PASSED — setup is the standard."
else
    echo "VERIFY FAILED — see ✗ lines above."
fi
exit "$FAIL"