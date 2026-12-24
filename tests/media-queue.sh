#!/bin/sh
# The image tool's queue (scripts/media-queue.py), inside the server image with the hosted
# server's memory:
#   docker run --rm --memory 512m --memory-swap 512m --entrypoint sh \
#     -v "$PWD/tests/media-queue.sh:/t.sh:ro" contrapi:ci /t.sh
# 1. Three 48 MP originals (re-encoded at full size, the step that needs the most memory) made at
#    once all finish. Before the queue and the smaller pixel cache in policy.xml, two of the three
#    were killed for memory.
# 2. Waiting commands run one at a time, smallest ticket first, whatever order they arrived in.
# 3. A holder killed mid-run doesn't keep the queue stuck.
set -eu
cd /app/project
TOOL=./scripts/media-tool
QUEUE=scripts/media-queue.py
d=/tmp/vantage-run-queue-test
rm -rf "$d"; mkdir -p "$d"
export MEDIA_QUEUE_DIR="$d/queue"
fail() { echo "FAIL: $1"; exit 1; }

# A 48 MP image (8000 x 6000) of noisy rows, written as a PNG (Python's standard library can),
# row by row so the generator itself stays small; each row repeats a 240-byte noise run, so the
# PNG compresses while the JPEG still has to hold every pixel.
python3 -I -S - "$d/a.png" <<'EOF'
import os, struct, sys, zlib
w, h = 8000, 6000
pool = [b"\x00" + os.urandom(240) * (w * 3 // 240) for _ in range(32)]
def chunk(f, t, b): f.write(struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b)))
with open(sys.argv[1], "wb") as f:
    f.write(b"\x89PNG\r\n\x1a\n")
    chunk(f, b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    z = zlib.compressobj(6)
    for y in range(h):
        out = z.compress(pool[(y * 7) % 32])
        if out: chunk(f, b"IDAT", out)
    chunk(f, b"IDAT", z.flush())
    chunk(f, b"IEND", b"")
EOF
# A photo is a JPEG, and re-encoding one at full size needs far more memory than a PNG.
convert "PNG:$d/a.png" -quality 92 "JPEG:$d/a.jpg"
rm -f "$d/a.png"
cp "$d/a.jpg" "$d/b.jpg"; cp "$d/a.jpg" "$d/c.jpg"
# Written out, so their pages don't count against the memory the renders get.
sync

echo "1. three 48 MP JPEG originals at once"
for x in a b c; do
  ( if "$TOOL" --ticket "2026$x" render "$d/$x.jpg" "$d/$x.out.jpg" original >"$d/$x.json"; then echo ok > "$d/$x.rc"; else echo "$?" > "$d/$x.rc"; fi ) &
done
wait
for x in a b c; do
  [ "$(cat "$d/$x.rc")" = ok ] || fail "render $x exited $(cat "$d/$x.rc"): $(cat "$d/$x.json")"
  grep -q '"width":8000' "$d/$x.json" || fail "render $x answered $(cat "$d/$x.json")"
done
echo "   all three finished"

echo "2. one at a time, smallest ticket first"
log="$d/order.log"; : > "$log"
job() { python3 -I -S "$QUEUE" "$1" sh -c "echo start $1 >> $log; sleep $2; echo end $1 >> $log"; }
job 1 1 &
sleep 0.3
job 4 0.2 & sleep 0.05
job 2 0.2 & sleep 0.05
job 3 0.2 &
wait
expected="start 1
end 1
start 2
end 2
start 3
end 3
start 4
end 4"
[ "$(cat "$log")" = "$expected" ] || { cat "$log"; fail "order"; }
echo "   1, then 2, 3, 4 (arrived 4, 2, 3), never two at once"

echo "3. a killed holder lets the next one run"
python3 -I -S "$QUEUE" 0 sleep 30 &
holder=$!
sleep 0.5
kill -9 "$holder"
start=$(date +%s)
python3 -I -S "$QUEUE" 9 true || fail "the next command failed"
[ $(( $(date +%s) - start )) -lt 3 ] || fail "the queue waited for the killed holder"
[ -z "$(ls "$MEDIA_QUEUE_DIR")" ] || [ "$(ls "$MEDIA_QUEUE_DIR")" = running.lock ] || fail "tickets left: $(ls "$MEDIA_QUEUE_DIR")"
echo "   ran at once; no tickets left"
rm -rf "$d"
echo "media queue: pass"
