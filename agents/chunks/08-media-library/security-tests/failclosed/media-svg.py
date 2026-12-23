# A stand-in reader that never finishes: burns CPU (argv[1] == "probe") or sleeps ("clean"),
# to show scripts/media-tool's limits kill it and the tool fails closed. Used by run.sh only.
import sys
import time

if sys.argv[1] == "probe":
    while True:
        pass
time.sleep(60)
