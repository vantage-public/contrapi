"""media-svg: reads and cleans an uploaded SVG for the Media Library (chunk 08). Run by
scripts/media-tool as `python3 -I media-svg.py <probe|clean> <in> [<out>]`, never by ImageMagick
(which would follow external references in an SVG).

  probe <in>         -> {"valid": true, "width": w, "height": h} or {"valid": false, "reason": ...}
  clean <in> <out>   -> writes the cleaned SVG to <out>, answers {"width", "height", "bytes"};
                        exit 1 with {"error": ...} when the file is refused

Refused: over MAX_BYTES, a DOCTYPE or ENTITY anywhere (no entity can expand, no external file or
URL is read), anything that doesn't parse as XML, a root that isn't <svg>.
Cleaned (an allow-list; the cleaned bytes are what gets published, never the upload):
  - elements: only SVG elements of ALLOWED_ELEMENTS; everything else (script, foreignObject,
    iframe, object, embed, animate, set, elements of other namespaces, ...) goes with its content;
  - attributes: only ALLOWED_ATTRS (no on*, no xml:base, no other namespaces); href and
    xlink:href only as a `#fragment` or a data:image/png|jpeg|gif|webp address;
  - any value or <style> text with `javascript:`, `@import`, `expression(` or a url(...) that
    isn't `url(#fragment)` (or a raster data address) is dropped;
  - comments, processing instructions (xml-stylesheet) and CDATA markers don't survive the
    re-serialisation.
Spec: agents/chunks/08-media-library/notes/upload-and-formats.md ("SVG")
"""

import json
import re
import sys
import xml.etree.ElementTree as ET

MAX_BYTES = 5 * 1024 * 1024
MAX_ELEMENTS = 50000
SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"
XML_NS = "http://www.w3.org/XML/1998/namespace"

ALLOWED_ELEMENTS = {
    "svg", "a", "g", "defs", "symbol", "use", "title", "desc", "metadata", "switch",
    "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "textPath",
    "image",
    "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask", "marker",
    "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite",
    "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDistantLight",
    "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur",
    "feImage", "feMerge", "feMergeNode", "feMorphology", "feOffset", "fePointLight",
    "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence",
    "style", "view",
}

ALLOWED_ATTRS = {
    # structure and geometry
    "id", "class", "style", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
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
    "requiredFeatures", "requiredExtensions", "systemLanguage", "media", "lang",
}

RASTER_DATA = re.compile(r"^data:image/(png|jpeg|jpg|gif|webp)(;base64)?,", re.I)
URL_REF = re.compile(r"url\s*\(\s*(['\"]?)(.*?)\1\s*\)", re.I | re.S)
CONTROL = re.compile(r"[\x00-\x20\x7f]+")


class Refused(Exception):
    pass


def compact(value):
    """The value lower-cased without spaces and control characters (`java\tscript:` included)."""
    return CONTROL.sub("", value).lower()


def unsafe_text(value):
    """True when a value or style text could run script or reach outside the file."""
    c = compact(value)
    if "javascript:" in c or "vbscript:" in c or "@import" in c or "expression(" in c:
        return True
    if "\\" in value:  # CSS escapes could spell url( or javascript: past the checks
        return True
    for m in URL_REF.finditer(value):
        target = CONTROL.sub("", m.group(2))
        if not (target.startswith("#") or RASTER_DATA.match(target)):
            return True
    if "url(" in c and not URL_REF.search(value):
        return True
    return False


def safe_href(value):
    v = CONTROL.sub("", value)
    return v.startswith("#") or bool(RASTER_DATA.match(v))


def local(tag):
    """(namespace, local name) of an element or attribute name."""
    if tag.startswith("{"):
        ns, _, name = tag[1:].partition("}")
        return ns, name
    return "", tag


def parse(path):
    with open(path, "rb") as fh:
        data = fh.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise Refused("SVG files can be at most 5 MB")
    low = data.lower()
    # No DTD at all: nothing can declare an entity, so nothing can expand or be fetched.
    if b"<!doctype" in low or b"<!entity" in low or b"<!element" in low or b"<!attlist" in low:
        raise Refused("SVG files with a DOCTYPE or ENTITY aren't accepted")
    try:
        root = ET.fromstring(data, parser=ET.XMLParser())
    except Exception:
        raise Refused("This SVG file can't be read")
    ns, name = local(root.tag)
    if name != "svg" or ns not in (SVG_NS, ""):
        raise Refused("This file isn't an SVG image")
    count = sum(1 for _ in root.iter())
    if count > MAX_ELEMENTS:
        raise Refused("This SVG file is too complex")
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
            if keep and aname == "href":
                keep = safe_href(value)
            if keep and unsafe_text(value):
                keep = False
            if not keep:
                removed.append("@" + aname)
                del node.attrib[key]
        for child in list(node):
            if not isinstance(child.tag, str):
                node.remove(child)  # comments and processing instructions
                continue
            cns, cname = local(child.tag)
            if cns not in (SVG_NS, "") or cname not in ALLOWED_ELEMENTS:
                removed.append(cname)
                node.remove(child)
                continue
            if cname == "style" and unsafe_text("".join(child.itertext())):
                removed.append("style")
                node.remove(child)
                continue
            stack.append(child)


def main(argv):
    if len(argv) < 3 or argv[1] not in ("probe", "clean"):
        print(json.dumps({"error": "usage: media-svg probe <in> | clean <in> <out>"}))
        return 2
    cmd, src = argv[1], argv[2]
    try:
        root = parse(src)
    except Refused as e:
        if cmd == "probe":
            print(json.dumps({"valid": False, "width": None, "height": None, "reason": str(e)}))
            return 0
        print(json.dumps({"error": str(e)}))
        return 1
    removed = []
    clean_element(root, removed)
    w, h = dimensions(root)
    if cmd == "probe":
        print(json.dumps({"valid": True, "width": w, "height": h, "removed": len(removed)}))
        return 0
    if len(argv) < 4:
        print(json.dumps({"error": "no output"}))
        return 2
    ET.register_namespace("", SVG_NS)
    ET.register_namespace("xlink", XLINK_NS)
    body = ET.tostring(root, encoding="unicode")
    out = ('<?xml version="1.0" encoding="UTF-8"?>\n' + body + "\n").encode("utf-8")
    with open(argv[3], "wb") as fh:
        fh.write(out)
    print(json.dumps({"width": w, "height": h, "bytes": len(out), "removed": removed}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
