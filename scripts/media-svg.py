"""media-svg: reads and cleans an uploaded SVG for the Media Library (chunk 08). Run by
scripts/media-tool as `python3 -I -S media-svg.py <probe|clean> <in> [<out>]`, never by
ImageMagick (which would follow external references in an SVG).

  probe <in>         -> {"valid": true, "width": w, "height": h} or {"valid": false, "reason": ...}
  clean <in> <out>   -> writes the cleaned SVG to <out>, answers {"width", "height", "bytes"};
                        exit 1 with {"error": ...} when the file is refused

Refused (while parsing, by expat's own handlers, so no encoding trick hides a declaration):
  - not strict UTF-8: a NUL byte, a UTF-16/32 byte-order mark, an XML declaration naming another
    encoding, bytes that don't decode as UTF-8;
  - any DOCTYPE, ENTITY, ELEMENT or ATTLIST declaration, any external entity reference, any
    processing instruction (xml-stylesheet included): no entity can expand (billion laughs), no
    external file or URL can be read (XXE);
  - over 5 MB in or out, more than 50 000 elements, nesting deeper than 256, XML that doesn't
    parse, a root that isn't <svg>.
Cleaned (allow-lists; the cleaned bytes are what gets published, never the upload):
  - elements: only ALLOWED_ELEMENTS in the SVG namespace; everything else (script, style,
    foreignObject, iframe, object, embed, animate, set, other namespaces, ...) goes with its
    content. No <style> element and no style attribute survive: CSS isn't parsed at all;
  - attributes: only ALLOWED_ATTRS (no on*, no style, no xml:base, no other namespace but
    xlink:href); href and xlink:href only as `#fragment` or data:image/png|jpeg|gif|webp;
  - values are capped before any check (2 000 characters; `d` and `points` 1 MB and checked
    by their characters only; an href 5 MB), and every check is linear in the value's length;
  - any other value is dropped when it holds `/*`, `\\`, `@`, `javascript:`, `vbscript:`,
    a function other than url()/rgb()/hsl()/transform functions, or a `url(` that isn't exactly
    `url(#id)`;
  - comments and CDATA markers don't survive the re-serialisation.
Spec: agents/chunks/08-media-library/notes/upload-and-formats.md ("Untrusted files")
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from xml.parsers import expat

MAX_BYTES = 5 * 1024 * 1024
MAX_OUT_BYTES = 5 * 1024 * 1024
MAX_ELEMENTS = 50000
MAX_DEPTH = 256
SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"
XML_NS = "http://www.w3.org/XML/1998/namespace"

ALLOWED_ELEMENTS = {
    "svg", "a", "g", "defs", "symbol", "use", "title", "desc", "switch",
    "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "textPath",
    "image",
    "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask", "marker",
    "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite",
    "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDistantLight",
    "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur",
    "feImage", "feMerge", "feMergeNode", "feMorphology", "feOffset", "fePointLight",
    "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence",
    "view",
}

ALLOWED_ATTRS = {
    # structure and geometry
    "id", "class", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
    "width", "height", "d", "points", "viewBox", "preserveAspectRatio", "transform",
    "version", "pathLength", "dx", "dy", "rotate", "textLength", "lengthAdjust",
    "startOffset", "method", "spacing", "side",
    "href",
    # presentation
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity",
    "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray",
    "stroke-dashoffset", "opacity", "color", "display", "visibility", "overflow",
    "clip-path", "clip-rule", "clipPathUnits", "mask", "maskUnits", "maskContentUnits",
    "filter", "filterUnits", "primitiveUnits", "marker-start", "marker-mid", "marker-end",
    "markerWidth", "markerHeight", "markerUnits", "refX", "refY", "orient",
    "font-family", "font-size", "font-style", "font-weight", "font-variant", "font-stretch",
    "text-anchor", "dominant-baseline", "alignment-baseline", "baseline-shift",
    "letter-spacing", "word-spacing", "text-decoration", "writing-mode", "direction",
    "unicode-bidi", "stop-color", "stop-opacity", "offset", "gradientUnits",
    "gradientTransform", "spreadMethod", "fx", "fy", "fr", "patternUnits",
    "patternContentUnits", "patternTransform", "color-interpolation",
    "color-interpolation-filters", "flood-color", "flood-opacity", "lighting-color",
    "shape-rendering", "text-rendering", "image-rendering", "mix-blend-mode", "isolation",
    "vector-effect", "paint-order",
    # filter primitives
    "in", "in2", "result", "mode", "type", "values", "tableValues", "slope", "intercept",
    "amplitude", "exponent", "operator", "k1", "k2", "k3", "k4", "order", "kernelMatrix",
    "divisor", "bias", "targetX", "targetY", "edgeMode", "kernelUnitLength",
    "preserveAlpha", "surfaceScale", "diffuseConstant", "specularConstant",
    "specularExponent", "scale", "xChannelSelector", "yChannelSelector", "azimuth",
    "elevation", "z", "pointsAtX", "pointsAtY", "pointsAtZ", "limitingConeAngle",
    "stdDeviation", "radius", "baseFrequency", "numOctaves", "seed", "stitchTiles",
    # misc
    "requiredFeatures", "requiredExtensions", "systemLanguage", "lang",
}

# Functions a presentation value may call; url() is checked on its own (FRAGMENT_URL).
ALLOWED_FUNCTIONS = {"url", "rgb", "rgba", "hsl", "hsla", "matrix", "translate", "scale",
                     "rotate", "skewx", "skewy"}
FRAGMENT_URL = re.compile(r"^\s*url\(\s*#[A-Za-z0-9_.:-]+\s*\)\s*$")
# Value caps: a longer value is dropped before any check runs. Path data (d, points) gets a
# larger cap and is checked by its characters only; an href may carry a raster data address.
MAX_VALUE = 2000
MAX_PATH_VALUE = 1024 * 1024
PATH_ATTRS = {"d", "points"}
PATH_CHARS = frozenset("0123456789eE.,+- \t\r\nMmZzLlHhVvCcSsQqTtAa")
IDENT_CHARS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")
RASTER_DATA = re.compile(r"^data:image/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]*$", re.I)
CONTROL = re.compile(r"[\x00-\x20\x7f]+")
XML_DECL = re.compile(rb"^<\?xml\s[^>]*?encoding\s*=\s*([\"'])([A-Za-z0-9._-]*)\1", re.S)


class Refused(Exception):
    pass


def compact(value):
    """The value lower-cased without spaces and control characters (`java\tscript:` included)."""
    return CONTROL.sub("", value).lower()


def functions_ok(value):
    """Every `name(` in the value names an allowed function. Linear: each piece between two
    "(" is looked at once, from its end back over the identifier (no regex, no backtracking)."""
    if "(" not in value:
        return True
    pieces = value.split("(")
    for before in pieces[:-1]:
        s = before.rstrip()
        i = len(s)
        while i > 0 and s[i - 1] in IDENT_CHARS:
            i -= 1
        if s[i:].lower() not in ALLOWED_FUNCTIONS:
            return False
    return True


def safe_value(value, name=""):
    """True when a presentation or geometry value can't run script or reach outside the file."""
    if name in PATH_ATTRS:
        # Numbers, separators and path commands only: nothing else to check.
        return len(value) <= MAX_PATH_VALUE and set(value) <= PATH_CHARS
    if len(value) > MAX_VALUE:
        return False
    c = compact(value)
    if "/*" in value or "\\" in value or "@" in value or "expression(" in c:
        return False
    if "javascript:" in c or "vbscript:" in c:
        return False
    if "url(" in c and not FRAGMENT_URL.match(value):
        return False
    return functions_ok(value)


def safe_href(value):
    if len(value) > MAX_BYTES:
        return False
    v = CONTROL.sub("", value)
    if v.startswith("#"):
        return re.fullmatch(r"#[A-Za-z0-9_.:-]+", v) is not None
    return bool(RASTER_DATA.match(value.strip()))


def local(tag):
    """(namespace, local name) of an element or attribute name."""
    if tag.startswith("{"):
        ns, _, name = tag[1:].partition("}")
        return ns, name
    return "", tag


def refuse(why):
    def handler(*_args):
        raise Refused(why)
    return handler


def check_encoding(data):
    """Strict UTF-8 only: refuses what could smuggle a declaration past the parser's eyes."""
    if b"\x00" in data:
        raise Refused("SVG files must be UTF-8 text")
    for bom in (b"\xff\xfe", b"\xfe\xff", b"\x00\x00\xfe\xff", b"\xff\xfe\x00\x00"):
        if data.startswith(bom):
            raise Refused("SVG files must be UTF-8 text")
    body = data[3:] if data.startswith(b"\xef\xbb\xbf") else data
    m = XML_DECL.match(body[:256])
    if m and m.group(2).lower() not in (b"utf-8", b"utf8"):
        raise Refused("SVG files must be UTF-8 text")
    try:
        body.decode("utf-8", errors="strict")
    except UnicodeDecodeError:
        raise Refused("SVG files must be UTF-8 text")
    return body


def parse(path):
    with open(path, "rb") as fh:
        data = fh.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise Refused("SVG files can be at most 5 MB")
    body = check_encoding(data)

    # expat directly, with the encoding forced to UTF-8 and every declaration refused by its
    # handler: the parser sees the same bytes we checked.
    p = expat.ParserCreate(encoding="UTF-8", namespace_separator=" ")
    p.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    p.StartDoctypeDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.EntityDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.UnparsedEntityDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.NotationDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.ElementDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.AttlistDeclHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.ExternalEntityRefHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.SkippedEntityHandler = refuse("SVG files with a DOCTYPE or ENTITY aren't accepted")
    p.ProcessingInstructionHandler = refuse("SVG files with processing instructions aren't accepted")

    def qname(name):
        uri, sep, loc = name.rpartition(" ")
        return "{%s}%s" % (uri, loc) if sep else loc

    # TreeBuilder keeps text as a list of pieces joined once per element boundary, so many tiny
    # character-data events cost linear time.
    tb = ET.TreeBuilder()
    state = {"depth": 0, "count": 0}

    def start(name, attrs):
        state["count"] += 1
        state["depth"] += 1
        if state["count"] > MAX_ELEMENTS or state["depth"] > MAX_DEPTH:
            raise Refused("This SVG file is too complex")
        tb.start(qname(name), {qname(k): v for k, v in attrs.items()})

    def end(name):
        state["depth"] -= 1
        tb.end(qname(name))

    p.StartElementHandler = start
    p.EndElementHandler = end
    p.CharacterDataHandler = tb.data
    try:
        p.Parse(body, True)
        root = tb.close()
    except Refused:
        raise
    except Exception:
        raise Refused("This SVG file can't be read")
    if root is None:
        raise Refused("This SVG file can't be read")
    ns, name = local(root.tag)
    if name != "svg" or ns not in (SVG_NS, ""):
        raise Refused("This file isn't an SVG image")
    return root


def number(text):
    """A length in px (or unitless) as a whole number, else None."""
    if text is None:
        return None
    m = re.fullmatch(r"\s*([0-9]+(?:\.[0-9]+)?)\s*(px)?\s*", text)
    if not m:
        return None
    v = round(float(m.group(1)))
    return v if v > 0 else None


def dimensions(root):
    w, h = number(root.get("width")), number(root.get("height"))
    if w is None or h is None:
        vb = (root.get("viewBox") or "").replace(",", " ").split()
        if len(vb) == 4:
            try:
                vw, vh = round(float(vb[2])), round(float(vb[3]))
                if vw > 0 and vh > 0:
                    if w is None and h is None:
                        w, h = vw, vh
                    elif w is None:
                        w = round(h * vw / vh)
                    else:
                        h = round(w * vh / vw)
            except ValueError:
                pass
    return w, h


def clean_element(el, removed):
    """Cleans `el` in place (its attributes and children, depth first, without recursion)."""
    stack = [el]
    while stack:
        node = stack.pop()
        # Elements without a namespace (an <svg> without xmlns) are read as SVG.
        ns, name = local(node.tag)
        if ns == "":
            node.tag = "{%s}%s" % (SVG_NS, name)
        for key in list(node.attrib):
            ans, aname = local(key)
            value = node.attrib[key]
            keep = False
            if ans == "" and aname in ALLOWED_ATTRS:
                keep = True
            elif ans == XLINK_NS and aname == "href":
                keep = True
            elif ans == XML_NS and aname in ("space", "lang"):
                keep = True
            if keep:
                keep = safe_href(value) if aname == "href" else safe_value(value, aname)
            if not keep:
                removed.append("@" + aname)
                del node.attrib[key]
        for child in list(node):
            cns, cname = local(child.tag)
            if cns not in (SVG_NS, "") or cname not in ALLOWED_ELEMENTS:
                removed.append(cname)
                node.remove(child)  # with its content and the text after it
                continue
            stack.append(child)


def main(argv):
    if len(argv) < 3 or argv[1] not in ("probe", "clean"):
        print(json.dumps({"error": "usage: media-svg probe <in> | clean <in> <out>"}))
        return 2
    cmd, src = argv[1], argv[2]
    try:
        root = parse(src)
        removed = []
        clean_element(root, removed)
        w, h = dimensions(root)
        ET.register_namespace("", SVG_NS)
        ET.register_namespace("xlink", XLINK_NS)
        body = ET.tostring(root, encoding="unicode")
        out = ('<?xml version="1.0" encoding="UTF-8"?>\n' + body + "\n").encode("utf-8")
        if len(out) > MAX_OUT_BYTES:
            raise Refused("SVG files can be at most 5 MB")
    except Refused as e:
        if cmd == "probe":
            print(json.dumps({"valid": False, "width": None, "height": None, "reason": str(e)}))
            return 0
        print(json.dumps({"error": str(e)}))
        return 1
    except RecursionError:
        msg = "This SVG file is too complex"
        print(json.dumps({"valid": False, "width": None, "height": None, "reason": msg}
                         if cmd == "probe" else {"error": msg}))
        return 0 if cmd == "probe" else 1
    if cmd == "probe":
        print(json.dumps({"valid": True, "width": w, "height": h, "removed": len(removed)}))
        return 0
    if len(argv) < 4:
        print(json.dumps({"error": "no output"}))
        return 2
    with open(argv[3], "wb") as fh:
        fh.write(out)
    print(json.dumps({"width": w, "height": h, "bytes": len(out), "removed": removed}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
