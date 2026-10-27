"""Reorders the slides of a deck file in place (server side of the slide overview).

    python engine/deckedit.py

Without arguments (Run button) it lists the slide blocks of the deck next to the
engine folder (../index.html), or of examples/tour/index.html in the framework
repo. serve.py calls handle() for requests to /_alexplain/edit. Standard library only.

Slide blocks
    Only the first <deck ...>...</deck> counts. Inside it, every <slide ...> that is
    not inside an HTML comment opens a block, and the first </slide> after it closes
    the block (slides do not nest). Each block owns the comments and whitespace
    directly in front of its <slide>, back to the end of the previous block (for the
    first slide: the end of the <deck ...> tag), up to and including its </slide>.
    So comments and blank lines in front of a slide travel with it. Other markup
    between slides (typically <data> elements at the top of the deck) is not owned
    by any slide and stays at its position in the sequence, as does the text after
    the last </slide> up to </deck>.

Move semantics (apply_move, mirrored by the browser)
    items has n entries. The op {"op": "move", "from": [i, j], "to": k} takes the
    contiguous range items[i..j] (inclusive, 0-based, 0 <= i <= j < n) and inserts
    it at gap k of the ORIGINAL order (0 <= k <= n; gap 0 is before the first item,
    gap n after the last, gap g lies between items[g-1] and items[g]). Gaps i..j+1
    touch or lie inside the range, so k in [i, j+1] changes nothing. Examples with
    items = [a, b, c, d, e]:
        move [0, 0] to 3  -> [b, c, a, d, e]
        move [3, 4] to 1  -> [a, d, e, b, c]
        move [1, 2] to 5  -> [a, d, e, b, c]
        move [1, 2] to 2  -> unchanged
    Ops in a request are applied in sequence, each against the order left by the
    previous one.

Attribute semantics (set_attr)
    {"op": "set-attr", "from": [i, j], "name": "hidden", "value": true} changes the
    opening <slide> tag of every slide in the inclusive range [i, j]. Like for move,
    the indices refer to the order CURRENT at that point of the op sequence, so after
    a move they count in the moved order. name matches ^[a-zA-Z][a-zA-Z0-9-]*$ and
    must not be "id". value true sets a bare boolean attribute (hidden), false or
    null removes the attribute, a string sets name="value" (" written as &quot;,
    control characters refused). Attribute names match as whole names and case
    insensitively (hidden never matches data-hidden), existing values may be double
    quoted, single quoted or bare. An existing attribute is rewritten in place (the
    name keeps its spelling, later duplicates are dropped), a new one is appended
    after the last attribute (before any trailing whitespace, "/" and ">"), a removed
    one goes together with the one whitespace character in front of it. Only the
    touched opening tags change.

Writing
    Before anything changes, the slide ids sent by the browser must match the file
    (same count, same id per position, "" for slides without id). Otherwise the
    file was edited in the meantime and nothing is written. Bytes outside the moved
    blocks stay identical, line endings are not touched. The previous content goes
    to <file>.bak. Only .html files under the server root are written.
"""
import dataclasses
import json
import os
import pathlib
import re
import urllib.parse

VERSION = 1
ENDPOINT = "/_alexplain/edit"


class EditError(Exception):
    """Request cannot be applied. status is the HTTP status to answer with."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


@dataclasses.dataclass(frozen=True)
class Block:
    start: int   # start of the owned span (comments and whitespace before <slide>)
    end: int     # end of the owned span (just after </slide>)
    tag: str     # opening tag text, e.g. '<slide id="title" bare>'
    id: str      # id attribute of the opening tag or ""
    open: int = 0  # offset of "<slide" itself


_ID = re.compile(r"""\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""", re.I)


def _find_tag(html, name, pos, end=None):
    """Offset of the next '<name' (followed by whitespace, '>' or '/') outside comments, or -1."""
    end = len(html) if end is None else end
    pat = re.compile(r"<!--|<" + re.escape(name) + r"(?=[\s>/])", re.I)
    while True:
        m = pat.search(html, pos, end)
        if not m:
            return -1
        if m.group(0) == "<!--":
            close = html.find("-->", m.end(), end)
            if close < 0:
                return -1
            pos = close + 3
            continue
        return m.start()


def _tag_end(html, pos):
    """Offset just after the '>' that closes the tag starting at pos (quote aware)."""
    quote = None
    for p in range(pos, len(html)):
        c = html[p]
        if quote:
            if c == quote:
                quote = None
        elif c in "\"'":
            quote = c
        elif c == ">":
            return p + 1
    raise EditError(f"Unclosed tag at offset {pos}.", 409)


def _deck_span(html):
    """(content start, content end) of the first <deck>: after its opening tag, before </deck>."""
    d = _find_tag(html, "deck", 0)
    if d < 0:
        raise EditError("No <deck> found in the file.", 409)
    start = _tag_end(html, d)
    close = _find_tag(html, "/deck", start)
    if close < 0:
        raise EditError("No </deck> found in the file.", 409)
    return start, close


def _lead(html, pos, stop):
    """Start of the run of whitespace and comments that ends at stop (searched from pos)."""
    run = None
    p = pos
    while p < stop:
        if html.startswith("<!--", p):
            close = html.find("-->", p + 4, stop)
            if close < 0:   # cannot happen: _find_tag skipped complete comments only
                return stop
            run = p if run is None else run
            p = close + 3
        elif html[p].isspace():
            run = p if run is None else run
            p += 1
        else:
            run = None
            p += 1
    return stop if run is None else run


def slide_blocks(html):
    """Top-level slide blocks of the first <deck>, see the module docstring."""
    pos, stop = _deck_span(html)
    blocks = []
    while True:
        s = _find_tag(html, "slide", pos, stop)
        if s < 0:
            break
        tag_end = _tag_end(html, s)
        close = _find_tag(html, "/slide", tag_end, stop)
        if close < 0:
            raise EditError(f"<slide> at line {line_of(html, s)} is not closed before </deck>.", 409)
        end = _tag_end(html, close)
        tag = html[s:tag_end]
        m = _ID.search(tag)
        sid = next((g for g in m.groups() if g is not None), "") if m else ""
        blocks.append(Block(_lead(html, pos, s), end, tag, sid, s))
        pos = end
    return blocks


def line_of(html, offset):
    return html.count("\n", 0, offset) + 1


def apply_move(items, i, j, k):
    """New list with items[i..j] moved to gap k of the original order (see module docstring)."""
    n = len(items)
    if not all(isinstance(x, int) and not isinstance(x, bool) for x in (i, j, k)):
        raise EditError("move: from and to must be integers.")
    if not (0 <= i <= j < n):
        raise EditError(f"move: range [{i}, {j}] is outside 0..{n - 1}.")
    if not (0 <= k <= n):
        raise EditError(f"move: gap {k} is outside 0..{n}.")
    items = list(items)
    if i <= k <= j + 1:
        return items
    seg = items[i:j + 1]
    rest = items[:i] + items[j + 1:]
    at = k if k < i else k - len(seg)
    return rest[:at] + seg + rest[at:]


_ATTR_NAME = re.compile(r"[a-zA-Z][a-zA-Z0-9-]*\Z")
_ATTR = re.compile(r"""([^\s"'>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?""")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def _check_attr(name, value):
    if not isinstance(name, str) or not _ATTR_NAME.match(name):
        raise EditError(f"set-attr: bad attribute name {name!r}.")
    if name.lower() == "id":
        raise EditError("set-attr: the id attribute cannot be changed here.")
    if value is not None and not isinstance(value, (bool, str)):
        raise EditError("set-attr: value must be true, false, null or a string.")
    if isinstance(value, str) and _CONTROL.search(value):
        raise EditError("set-attr: value must not contain control characters.")


def _attrs(tag):
    """(attrs, close) for an opening tag: attrs = [(name start, end, name)], close = offset of '/>' or '>'."""
    m = re.match(r"<[^\s>/]+", tag)
    if not m:
        raise EditError(f"Not an opening tag: {tag[:40]!r}.", 500)
    pos, out = m.end(), []
    while pos < len(tag):
        c = tag[pos]
        if c.isspace():
            pos += 1
        elif c == ">" or tag.startswith("/>", pos):
            return out, pos
        elif c == "/":
            pos += 1
        else:
            a = _ATTR.match(tag, pos)
            if not a:   # stray quote: cannot be parsed safely
                raise EditError(f"Cannot parse the tag {tag[:60]!r}.", 409)
            out.append((a.start(), a.end(), a.group(1)))
            pos = a.end()
    raise EditError(f"Unclosed tag {tag[:60]!r}.", 409)


def set_attr(tag, name, value):
    """Opening tag text with attribute name set (true / string) or removed (false / None)."""
    _check_attr(name, value)
    attrs, close = _attrs(tag)
    hits = [a for a in attrs if a[2].lower() == name.lower()]
    if value is None or value is False:
        drop, new = hits, None
    else:
        text = name if value is True else f'{name}="{value.replace(chr(34), "&quot;")}"'
        drop, new = hits[1:], text
        if hits:
            s, e, orig = hits[0]
            new = (s, e, orig + text[len(name):])
    for s, e, _ in reversed(drop):
        s -= 1 if s > 0 and tag[s - 1].isspace() else 0
        tag = tag[:s] + tag[e:]
    if isinstance(new, tuple):
        s, e, text = new
        tag = tag[:s] + text + tag[e:]
    elif new is not None:
        at = close
        while at > 0 and tag[at - 1].isspace():
            at -= 1
        tag = tag[:at] + " " + new + tag[at:]
    return tag


def _parse_op(op):
    """(kind, i, j, extra): extra is the gap for move, (name, value) for set-attr."""
    if not isinstance(op, dict):
        raise EditError("Each op must be an object.")
    kind = op.get("op")
    if kind not in ("move", "set-attr"):
        raise EditError(f"Unknown op: {kind!r}.")
    frm = op.get("from")
    if not (isinstance(frm, list) and len(frm) == 2):
        raise EditError(f"{kind}: from must be [i, j].")
    if kind == "move":
        return kind, frm[0], frm[1], op.get("to")
    if not all(isinstance(x, int) and not isinstance(x, bool) for x in frm):
        raise EditError("set-attr: from must be integers.")
    _check_attr(op.get("name"), op.get("value"))
    return kind, frm[0], frm[1], (op["name"], op.get("value"))


def _move_text(html, blocks, i, j, k):
    parts = apply_move([html[b.start:b.end] for b in blocks], i, j, k)   # validates i, j, k
    # Text between blocks that no slide owns stays at its position in the sequence.
    glue = [html[a.end:b.start] for a, b in zip(blocks, blocks[1:])] + [""]
    return html[:blocks[0].start] + "".join(p + g for p, g in zip(parts, glue)) + html[blocks[-1].end:]


def _set_attr_text(html, blocks, i, j, name, value):
    """(new html, number of tags that changed)."""
    if not 0 <= i <= j < len(blocks):
        raise EditError(f"set-attr: range [{i}, {j}] is outside 0..{len(blocks) - 1}.")
    changed = 0
    for b in reversed(blocks[i:j + 1]):
        new = set_attr(b.tag, name, value)
        if new != b.tag:
            html = html[:b.open] + new + html[b.open + len(b.tag):]
            changed += 1
    return html, changed


def apply(html, slides, ops):
    """html with ops applied. Raises EditError if slides (ids in DOM order) do not match the file."""
    return _apply(html, slides, ops)[0]


def _summary(moved, attrs):
    """'Moved 1 slide, set hidden on 2 slides' style text; attrs maps (verb, name) to a count."""
    def n(c):
        return f"{c} slide" + ("" if c == 1 else "s")
    out = [f"Moved {n(moved)}"] if moved or not attrs else []
    for (verb, name), c in attrs.items():
        out.append(f"set {name} on {n(c)}" if verb == "set" else f"removed {name} from {n(c)}")
    text = ", ".join(out)
    return text[0].upper() + text[1:]


def _apply(html, slides, ops):
    """(new html, summary text, slide count)."""
    blocks = slide_blocks(html)
    if not isinstance(slides, list) or not all(isinstance(s, str) for s in slides):
        raise EditError("slides must be a list of id strings.")
    if len(blocks) != len(slides):
        raise EditError(f"The file has {len(blocks)} slides, the page {len(slides)}. "
                        "The file was probably changed: reload the page.", 409)
    for n, (b, sid) in enumerate(zip(blocks, slides)):
        if b.id != sid:
            raise EditError(f"Slide {n + 1} is {b.id!r} in the file but {sid!r} in the page. "
                            "The file was probably changed: reload the page.", 409)
    if not isinstance(ops, list):
        raise EditError("ops must be a list.")
    parsed = [_parse_op(op) for op in ops]   # validate everything before changing anything
    moved, attrs, out, n = 0, {}, html, len(blocks)
    for kind, i, j, extra in parsed:
        if kind == "move":
            if not blocks:
                apply_move([], i, j, extra)   # raises: nothing to move
            out = _move_text(out, blocks, i, j, extra)
            if not i <= extra <= j + 1:
                moved += j - i + 1
        else:
            name, value = extra
            out, changed = _set_attr_text(out, blocks, i, j, name, value)
            if changed:
                key = ("removed" if value is None or value is False else "set", name.lower())
                attrs[key] = attrs.get(key, 0) + changed
        before = [b.id for b in blocks]
        blocks = slide_blocks(out)
        if len(blocks) != n or sorted(b.id for b in blocks) != sorted(before):
            raise EditError(f"Internal error: {kind} changed the slide structure, nothing written.", 500)
    return out, _summary(moved, attrs), n


def _json_body(body):
    try:
        data = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as e:
        raise EditError(f"Body is not valid JSON: {e}.")
    if not isinstance(data, dict):
        raise EditError("Body must be a JSON object.")
    return data


def _resolve(root, file):
    """Path of the page file under root. Raises EditError 403/404."""
    if not isinstance(file, str) or not file:
        raise EditError("file must be the page path, e.g. /index.html.")
    rel = urllib.parse.unquote(urllib.parse.urlsplit(file).path).lstrip("/")
    root = pathlib.Path(root).resolve()
    path = (root / rel).resolve()
    try:
        path.relative_to(root)
    except ValueError:
        raise EditError("Only files under the server root can be written.", 403)
    if path.suffix.lower() != ".html":
        raise EditError("Only .html files can be written.", 403)
    if not path.is_file():
        raise EditError(f"{rel} does not exist.", 404)
    return path


def handle(method, path, body, root):
    """(status, payload) for a request to /_alexplain/... ; root is the server root."""
    try:
        if urllib.parse.urlsplit(path).path.rstrip("/") != ENDPOINT:
            raise EditError("Unknown endpoint.", 404)
        if method == "GET":
            return 200, {"writable": True, "version": VERSION}
        if method != "POST":
            raise EditError(f"Method {method} not allowed.", 405)
        data = _json_body(body or b"")
        target = _resolve(root, data.get("file"))
        with open(target, encoding="utf-8", newline="") as f:
            old = f.read()
        new, summary, total = _apply(old, data.get("slides"), data.get("ops", []))
        if new == old:
            return 200, {"ok": True, "message": f"Nothing changed, {target.name} unchanged."}
        with open(target.with_name(target.name + ".bak"), "w", encoding="utf-8", newline="") as f:
            f.write(old)
        tmp = target.with_name(target.name + ".tmp")
        with open(tmp, "w", encoding="utf-8", newline="") as f:
            f.write(new)
        os.replace(tmp, target)
        return 200, {"ok": True, "message": f"{summary}, {total} slides written to {target.name}."}
    except EditError as e:
        return e.status, {"ok": False, "message": e.message}
    except UnicodeDecodeError:
        return 400, {"ok": False, "message": "The file is not UTF-8."}
    except OSError as e:
        return 500, {"ok": False, "message": f"Could not write: {e}."}


def main():
    here = pathlib.Path(__file__).resolve().parent.parent
    page = here / "index.html"
    if not page.exists():
        page = here / "examples" / "tour" / "index.html"
    with open(page, encoding="utf-8", newline="") as f:
        html = f.read()
    blocks = slide_blocks(html)
    print(f"{page}: {len(blocks)} slides")
    for n, b in enumerate(blocks):
        span = f"lines {line_of(html, b.open)}-{line_of(html, b.end - 1)}"
        text = html[b.start:b.open]
        own = line_of(html, b.start + len(text) - len(text.lstrip()))
        extra = f"  (with text from line {own})" if own < line_of(html, b.open) else ""
        print(f"{n:4}  {b.id or '(no id)':24} {span}{extra}")


if __name__ == "__main__":
    main()
