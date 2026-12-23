#!/bin/sh
# Crafted-file checks of scripts/media-tool (chunk 08 security fixes). Starts a canary HTTP
# listener on 127.0.0.1:8765 and runs the tool on each file; any request the listener logs is a
# fetch the tool (or ImageMagick) made. Usage: sh run.sh [<media-tool path>]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
TOOL="${1:-$HERE/../../../../scripts/media-tool}"
D="$HERE/vantage-run-local"
LOG="$HERE/canary.log"
: > "$LOG"
if command -v magick >/dev/null 2>&1; then magick() { command magick "$@"; }; else magick() { convert "$@"; }; fi
python3 -I -c '
import http.server, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        open(sys.argv[1], "a").write("FETCHED " + self.path + "\n"); self.send_response(404); self.end_headers()
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", 8765), H).serve_forever()
' "$LOG" &
CANARY=$!
sleep 1

# Normal inputs made fresh (ImageMagick builtins, outside the tool).
# (Made once locally; in the image the system policy is ours too, so they can't be made there.)
[ -f "$D/normal.png" ] || MAGICK_CONFIGURE_PATH= magick -size 300x200 gradient:red-blue "PNG:$D/normal.png"
[ -f "$D/normal.jpg" ] || MAGICK_CONFIGURE_PATH= magick -size 300x200 plasma:fractal -quality 90 "JPEG:$D/normal.jpg"

run() { printf '%-28s %s\n' "$1" "$(sh "$TOOL" "$@" 2>&1 | tr '\n' ' ')"; }
for f in normal.png normal.jpg normal.svg evil-script.svg xxe.svg canary.svg svg-named.png \
         mvg-url-trick.png canary.mvg postscript.png \
         css-image-set.svg css-comment.svg css-escape.svg style-children.svg latin1-decl.svg \
         utf16-bom-doctype.svg utf16le-doctype.svg billion-laughs.svg deep-nest.svg; do
  echo "== $f  (file: $(file --mime-type -b "$D/$f"))"
  run probe "$D/$f"
  for spec in original svg copy; do
    rm -f "$D/$f.out"
    run render "$D/$f" "$D/$f.out" "$spec"
  done
done
run render "$D/normal.png" "$D/normal.png.thumb" thumbnail 245 156
echo "== published evil-script.svg (cleaned)"
sh "$TOOL" render "$D/evil-script.svg" "$D/evil-script.svg.published" svg >/dev/null && cat "$D/evil-script.svg.published"
echo "== canary.svg (cleaned)"
sh "$TOOL" render "$D/canary.svg" "$D/canary.svg.published" svg >/dev/null && cat "$D/canary.svg.published"
for f in css-image-set.svg css-comment.svg css-escape.svg style-children.svg; do
  echo "== $f (cleaned)"
  sh "$TOOL" render "$D/$f" "$D/$f.published" svg >/dev/null && cat "$D/$f.published"
done
# The SVG reader on its own (the tool may type a UTF-16 file as XML text and never call it).
echo "== media-svg.py probe, directly"
for f in latin1-decl.svg utf16-bom-doctype.svg utf16le-doctype.svg billion-laughs.svg deep-nest.svg xxe.svg normal.svg; do
  printf '%-24s %s\n' "$f" "$(python3 -I -S "$(dirname "$TOOL")/media-svg.py" probe "$D/$f")"
done

# Denial of service: values and text built to be slow (make_dos_files.py), timed.
[ -f "$D/redos-attr-pairs.svg" ] || python3 -I "$HERE/make_dos_files.py" >/dev/null
echo "== slow-input files, timed"
for f in redos-attr-pairs.svg redos-attr-run.svg redos-attr-noparen.svg redos-attr-1999.svg \
         redos-path.svg text-newlines.svg text-elements.svg; do
  s=$(date +%s); r="$(sh "$TOOL" render "$D/$f" "$D/$f.out" svg 2>&1)"; e=$(date +%s)
  printf '%-24s %3ss %s\n' "$f" "$((e - s))" "$r"
done
# The limits: a copy of the tool beside a reader that never ends (failclosed/media-svg.py).
echo "== reader that never finishes: killed, tool fails closed"
cp "$TOOL" "$HERE/failclosed/media-tool"
s=$(date +%s); r="$(sh "$HERE/failclosed/media-tool" probe "$D/normal.svg" 2>&1)"; e=$(date +%s)
printf '%-24s %3ss %s\n' "probe (CPU loop)" "$((e - s))" "$r"
s=$(date +%s); r="$(sh "$HERE/failclosed/media-tool" render "$D/normal.svg" "$D/normal.svg.out" svg 2>&1)"; e=$(date +%s)
printf '%-24s %3ss %s\n' "render (sleeps)" "$((e - s))" "$r"
rm -f "$HERE/failclosed/media-tool" "$D"/*.out

# ImageMagick itself, under the policy, asked directly for the dangerous coders.
echo "== ImageMagick under the policy, asked directly"
export MAGICK_CONFIGURE_PATH="$(cd "$(dirname "$TOOL")" && pwd)/imagemagick"
for src in "SVG:$D/canary.svg" "MSVG:$D/canary.svg" "MVG:$D/canary.mvg" "url:http://127.0.0.1:8765/direct-url" \
           "http://127.0.0.1:8765/direct-http" "text:/etc/hosts" "@$D/canary.mvg" "PS:$D/postscript.png" "PNG:$D/canary.mvg"; do
  printf '%-40s ' "$src"; magick "$src" "PNG:$D/direct.out" 2>&1 | head -n 1; echo
done
sleep 1
echo "== canary log (empty = nothing fetched)"
cat "$LOG"
: > "$LOG"

# Control: the same files through ImageMagick without our policy (the local install's own), to
# show the canary would have caught a fetch. Skipped with NO_CONTROL=1 (the image has no curl).
if [ -z "${NO_CONTROL:-}" ]; then
  echo "== control: ImageMagick WITHOUT our policy"
  for src in "SVG:$D/canary.svg" "MVG:$D/canary.mvg"; do
    printf '%-40s ' "$(basename "$src")"; MAGICK_CONFIGURE_PATH= magick "$src" "PNG:$D/control.out" 2>&1 | head -n 1; echo
  done
  sleep 1
  echo "== control canary log"
  cat "$LOG"
fi
kill "$CANARY" 2>/dev/null
