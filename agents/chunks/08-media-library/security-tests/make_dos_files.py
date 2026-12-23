"""Writes the denial-of-service test SVGs into vantage-run-local/ (run with python3 -I).
- redos-attr-pairs.svg: a 2 MB fill of "a(" pairs (over the 2 000-character cap)
- redos-attr-run.svg:   a 1 MB run of "a" then "(" (over the cap)
- redos-attr-noparen.svg: 256 KB of "a" with no "(" (the old regex scanned it quadratically)
- redos-attr-1999.svg: 1 999 characters of "a(" (under the cap: the function scan itself)
- redos-path.svg:       a 1 MB `d` of "a(" pairs (path data checked by characters only)
- text-newlines.svg:    1 MB of text as "a\\n" pairs (hundreds of thousands of character events)
- text-elements.svg:    40 000 empty elements with text between them (about 1 MB)
"""
import os
import sys

out = os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])), "vantage-run-local")
head = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">'
files = {
    "redos-attr-pairs.svg": head + '<rect width="40" height="40" fill="' + "a(" * (1024 * 1024) + '"/></svg>\n',
    "redos-attr-run.svg": head + '<rect width="40" height="40" fill="' + "a" * (1024 * 1024) + '("/></svg>\n',
    "redos-attr-noparen.svg": head + '<rect width="40" height="40" fill="' + "a" * (256 * 1024) + '"/></svg>\n',
    "redos-attr-1999.svg": head + '<rect width="40" height="40" fill="' + ("a(" * 1000)[:1999] + '"/></svg>\n',
    "redos-path.svg": head + '<path d="' + "a(" * (512 * 1024) + '"/><rect width="40" height="40"/></svg>\n',
    "text-newlines.svg": head + "<text>" + "a\n" * (512 * 1024) + "</text></svg>\n",
    "text-elements.svg": head + "<text>" + ("x" * 25 + "<tspan/>") * 40000 + "</text></svg>\n",
}
for name, text in files.items():
    with open(os.path.join(out, name), "w", encoding="utf-8") as fh:
        fh.write(text)
    print(name, os.path.getsize(os.path.join(out, name)))
