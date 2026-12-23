"""media-queue: runs one image-tool command at a time, oldest upload first (chunk 08). Run by
scripts/media-tool as `python3 -I -S media-queue.py <ticket> <command> [args...]`: it waits its
turn, runs <command> and answers what it answered, holding the turn until it exits.

Why: decoding a 48 MP photo takes most of the hosted server's 512 MB; three uploads resized at
once ran it out of memory. One at a time, however many people upload.

The turn is an flock on `running.lock` in the queue folder; the kernel lets it go when its
holder dies, so a crash never leaves the queue stuck. Waiters each keep a ticket file named
`<ticket>~<pid>`, flocked by its owner (a ticket file nobody holds belongs to a dead waiter and is
removed). The waiter whose name sorts first takes the turn when it is free. The confirm action
passes the time it started as the ticket (`YYYYmmddHHMMSS.ffffff-<file id>`, UTC), so the second
step of an older upload goes ahead of newer uploads already waiting; without one, the time the
command arrived is used.

A waiter gives up after WAIT_SECONDS with {"error": "busy"} (exit 75); the confirm then fails
and the upload can be retried.
Spec: agents/chunks/08-media-library/notes/upload-and-formats.md ("One at a time")
"""

import fcntl
import json
import os
import re
import subprocess
import sys
import tempfile
import time

WAIT_SECONDS = 15 * 60
POLL_SECONDS = 0.1
TICKET = re.compile(r"^[0-9A-Za-z._:-]{1,64}$")


def fail(message, code):
    sys.stdout.write(json.dumps({"error": message}) + "\n")
    sys.exit(code)


def queue_dir():
    path = os.environ.get("MEDIA_QUEUE_DIR") or os.path.join(tempfile.gettempdir(), "contrapi-media-queue")
    os.makedirs(path, mode=0o700, exist_ok=True)
    st = os.stat(path)
    if st.st_uid != os.getuid() or st.st_mode & 0o077:
        fail("queue folder not private", 70)
    return path


def held_by_someone(path):
    """True when a live process holds the ticket file's lock."""
    try:
        fd = os.open(path, os.O_RDONLY)
    except FileNotFoundError:
        return False
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return True
    finally:
        os.close(fd)
    return False


def first_waiter(qdir, mine):
    """The name of the live ticket that sorts first; dead ones are removed on the way."""
    now = time.time()
    names = []
    for name in os.listdir(qdir):
        path = os.path.join(qdir, name)
        if name.startswith("."):
            # A ticket being made (locked, then renamed into place); leftovers of a crash go.
            try:
                if now - os.stat(path).st_mtime > 60:
                    os.unlink(path)
            except FileNotFoundError:
                pass
            continue
        if "~" not in name:
            continue
        if name != mine and not held_by_someone(path):
            try:
                os.unlink(path)
            except FileNotFoundError:
                pass
            continue
        names.append(name)
    return min(names) if names else None


def main():
    if len(sys.argv) < 3:
        fail("usage: media-queue.py <ticket> <command> [args...]", 64)
    ticket = sys.argv[1] or time.strftime("%Y%m%d%H%M%S", time.gmtime()) + ".%06d" % (time.time_ns() // 1000 % 1000000)
    if not TICKET.match(ticket):
        fail("bad ticket", 64)
    qdir = queue_dir()

    # The ticket: locked before it gets its name, so nobody sees it unheld.
    mine = "%s~%d" % (ticket, os.getpid())
    tmp = os.path.join(qdir, ".%s" % mine)
    tfd = os.open(tmp, os.O_RDWR | os.O_CREAT | os.O_TRUNC, 0o600)
    fcntl.flock(tfd, fcntl.LOCK_EX)
    os.rename(tmp, os.path.join(qdir, mine))

    lfd = os.open(os.path.join(qdir, "running.lock"), os.O_RDWR | os.O_CREAT, 0o600)
    deadline = time.monotonic() + WAIT_SECONDS
    while True:
        if first_waiter(qdir, mine) == mine:
            try:
                fcntl.flock(lfd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                pass
        if time.monotonic() > deadline:
            os.unlink(os.path.join(qdir, mine))
            fail("busy", 75)
        time.sleep(POLL_SECONDS)

    # Our turn: out of the queue; the turn is held here until the command exits (the command
    # doesn't inherit it, so a timer it leaves behind can't keep it).
    os.unlink(os.path.join(qdir, mine))
    os.close(tfd)
    try:
        code = subprocess.run(sys.argv[2:]).returncode
    except OSError as e:
        fail("couldn't run the tool: %s" % e.strerror, 70)
    sys.exit(code if code >= 0 else 128 - code)


if __name__ == "__main__":
    main()
