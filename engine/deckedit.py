r"""Edits the slides of a deck file in place (server side of the slide overview and editor).

    python engine/deckedit.py

Without arguments (Run button) it lists the slide blocks of the deck next to the
engine folder (../index.html), or of examples/tour/index.html in the framework
repo. serve.py calls handle() for requests to /_alexplain/edit. Standard library only.

Protocol (version 2)
    GET /_alexplain/edit answers {"writable": true, "version": 2}. With the query
    ?file=/index.html (page path under the server root) it adds the state of that
    file: "rev" (see Revisions), "deck" (the opening <deck ...> tag, from "<deck" up
    to and including its ">") and "slides", a list of {"id", "source"} per slide
    block, where source runs from "<slide" to just after "</slide>", WITHOUT the
    comments and whitespace the block owns in front of it.
    POST /_alexplain/edit takes {"file", "rev"?, "slides", "ops"} and answers
    {"ok", "message", "rev", "deck", "slides"} with the state after the write (or
    the unchanged state if nothing changed). Errors answer {"ok": false, "message"}
    with the HTTP status of the EditError.

Revisions
    rev is the sha1 hex digest of the file content (utf-8). If a POST carries a rev
    and it differs from the file on disk, the answer is 409 and nothing else is
    checked or written. Without rev only the slides check below protects the file.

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
    a move they count in the moved order. name matches ^[a-zA-Z][a-zA-Z0-9-]*$.
    value true sets a bare boolean attribute (hidden), false or
    null removes the attribute, a string sets name="value" (" written as &quot;,
    control characters refused). Attribute names match as whole names and case
    insensitively (hidden never matches data-hidden), existing values may be double
    quoted, single quoted or bare. An existing attribute is rewritten in place (the
    name keeps its spelling, later duplicates are dropped), a new one is appended
    after the last attribute (before any trailing whitespace, "/" and ">"), a removed
    one goes together with the one whitespace character in front of it. Only the
    touched opening tags change.
    With "target": "deck" (and no "from") the op rewrites the opening <deck ...>
    tag the same way, e.g. theme or progress; id is refused there.
    name "id" is allowed on slides only for a single slide (i == j): a string
    value must match ^[A-Za-z][A-Za-z0-9_-]*$ and must not be the id of any other
    slide (case-sensitive), false or null removes the id.

Replace, insert, delete
    {"op": "replace", "from": [i, i], "source": "<slide ...>...</slide>"} replaces
    the source of slide i (from "<slide" to after "</slide>", the owned lead stays).
    {"op": "insert", "to": k, "source": ...} inserts a new slide at gap k (0..n,
    gaps as for move). source must be exactly one slide block with nothing but
    whitespace around it; the stripped source is used. The slide id it carries may
    change (replace) or be new (insert), but must not be the id of any other slide.
    {"op": "delete", "from": [i, j]} removes blocks i..j together with their owned
    leads. Deleting every slide is allowed; the deck is then empty.
    Like for set-attr, all indices count in the order current at that point.

Insert layout
    The inserted text is "\n\n" + indent + source, where indent is the run of
    spaces and tabs in front of "<slide" of block k-1, else of block k, else two
    spaces. It goes in at the start of block k's owned lead (so a comment in front
    of block k stays with block k), for k == n right after the last </slide>, and in
    an empty deck right before </deck>: after any content still there (<data>
    elements), before the whitespace in front of </deck>. With the usual layout every block
    then still starts with "\n\n  <slide".

Line breaks
    The line breaks of a source (CRLF or LF, also mixed) are written as those of the
    file around them: for insert the file's (CRLF if its first line break is one,
    else LF), for replace those of the slide it replaces (the file's if that slide
    is one line). A replace with exactly the slide's current text changes nothing.

Writing
    Before anything changes, the slide ids sent by the browser must match the file
    (same count, same id per position, "" for slides without id). Otherwise the
    file was edited in the meantime and nothing is written. All ops are checked
    before anything is written; after each op the slide structure (count and ids)
    must be the expected one, else the request fails with 500. Bytes outside the
    touched blocks and tags stay identical, line endings are not touched. The
    previous content goes to <file>.bak. Only .html files under the server root are
    written.
"""
import dataclasses
import hashlib
import json
import os
import pathlib
import re
import urllib.parse

VERSION = 2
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
    start = _deck_tag(html)[1]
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
_SLIDE_ID = re.compile(r"[A-Za-z][A-Za-z0-9_-]*\Z")


def _check_attr(name, value, allow_id=False):
    if not isinstance(name, str) or not _ATTR_NAME.match(name):
        raise EditError(f"set-attr: bad attribute name {name!r}.")
    if name.lower() == "id" and not allow_id:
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


def set_attr(tag, name, value, allow_id=False):
    """Opening tag text with attribute name set (true / string) or removed (false / None)."""
    _check_attr(name, value, allow_id)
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


def _ints(*xs):
    return all(isinstance(x, int) and not isinstance(x, bool) for x in xs)


def _check_source(kind, source):
    """(stripped source, its id) if source is exactly one <slide>...</slide> block."""
    bad = EditError(f"{kind}: source must be exactly one <slide>...</slide> block.")
    if not isinstance(source, str):
        raise bad
    text = source.strip()
    if not (text[:6].lower() == "<slide" and text[-8:].lower() == "</slide>"):
        raise bad
    wrapped = "<deck>" + text + "</deck>"
    try:
        blocks = slide_blocks(wrapped)
    except EditError:
        raise bad
    if len(blocks) != 1 or blocks[0].open != 6 or blocks[0].end != len(wrapped) - 7:
        raise bad
    return text, blocks[0].id


def _parse_op(op):
    """Checked op as a dict with "op" and the fields that kind needs (indices not yet range checked)."""
    if not isinstance(op, dict):
        raise EditError("Each op must be an object.")
    kind = op.get("op")
    if kind not in ("move", "set-attr", "replace", "insert", "delete"):
        raise EditError(f"Unknown op: {kind!r}.")
    if kind == "set-attr" and op.get("target") is not None:
        if op["target"] != "deck":
            raise EditError(f"set-attr: unknown target {op['target']!r}.")
        name, value = op.get("name"), op.get("value")
        if isinstance(name, str) and name.lower() == "id":
            raise EditError("set-attr: the deck takes no id.")
        _check_attr(name, value)
        return {"op": kind, "deck": True, "name": name, "value": value}
    if kind == "insert":
        k = op.get("to")
        if not _ints(k):
            raise EditError("insert: to must be an integer.")
        text, sid = _check_source(kind, op.get("source"))
        return {"op": kind, "to": k, "source": text, "id": sid}
    frm = op.get("from")
    if not (isinstance(frm, list) and len(frm) == 2):
        raise EditError(f"{kind}: from must be [i, j].")
    i, j = frm
    if kind == "move":
        return {"op": kind, "i": i, "j": j, "to": op.get("to")}   # apply_move checks the types
    if not _ints(i, j):
        raise EditError(f"{kind}: from must be integers.")
    out = {"op": kind, "i": i, "j": j}
    if kind == "delete":
        return out
    if kind == "replace":
        if i != j:
            raise EditError("replace: from must be a single slide [i, i].")
        out["source"], out["id"] = _check_source(kind, op.get("source"))
        return out
    name, value = op.get("name"), op.get("value")
    _check_attr(name, value, allow_id=True)
    if name.lower() == "id":
        if i != j:
            raise EditError("set-attr: the id can only be set on a single slide.")
        if value is True or (isinstance(value, str) and not _SLIDE_ID.match(value)):
            raise EditError(f"set-attr: bad slide id {value!r}: it must start with a letter and "
                            "contain only letters, digits, _ and -.")
    out.update(name=name, value=value)
    return out


def _check_range(kind, i, j, n):
    if not 0 <= i <= j < n:
        raise EditError(f"{kind}: range [{i}, {j}] is outside 0..{n - 1}.")


def _check_unique(kind, sid, blocks, skip=None):
    """The id sid must not be used by any slide other than blocks[skip]."""
    if sid and any(b.id == sid for n, b in enumerate(blocks) if n != skip):
        raise EditError(f"{kind}: another slide already has the id {sid!r}.")


def _eol(html):
    """Newline style of the file: CRLF if its first line break is one."""
    nl = html.find("\n")
    return "\r\n" if nl > 0 and html[nl - 1] == "\r" else "\n"


def _with_eol(text, eol):
    """text with every line break (CRLF or LF) written as eol."""
    text = text.replace("\r\n", "\n")
    return text.replace("\n", eol) if eol != "\n" else text


def _indent(html, b):
    """Spaces and tabs directly in front of the <slide of block b."""
    line = html[html.rfind("\n", 0, b.open) + 1:b.open]
    return line[len(line.rstrip(" \t")):]


def _move_text(html, blocks, i, j, k):
    parts = apply_move([html[b.start:b.end] for b in blocks], i, j, k)   # validates i, j, k
    # Text between blocks that no slide owns stays at its position in the sequence.
    glue = [html[a.end:b.start] for a, b in zip(blocks, blocks[1:])] + [""]
    return html[:blocks[0].start] + "".join(p + g for p, g in zip(parts, glue)) + html[blocks[-1].end:]


def _set_attr_text(html, blocks, i, j, name, value):
    """(new html, number of tags that changed)."""
    _check_range("set-attr", i, j, len(blocks))
    changed = 0
    for b in reversed(blocks[i:j + 1]):
        new = set_attr(b.tag, name, value, allow_id=True)
        if new != b.tag:
            html = html[:b.open] + new + html[b.open + len(b.tag):]
            changed += 1
    return html, changed


def _deck_tag(html):
    """(start, end) of the opening <deck ...> tag."""
    d = _find_tag(html, "deck", 0)
    if d < 0:
        raise EditError("No <deck> found in the file.", 409)
    return d, _tag_end(html, d)


def _insert_text(html, blocks, k, source):
    n = len(blocks)
    if not 0 <= k <= n:
        raise EditError(f"insert: gap {k} is outside 0..{n}.")
    near = blocks[k - 1] if k > 0 else blocks[k] if blocks else None
    indent = _indent(html, near) if near else "  "
    if blocks:
        at = blocks[k].start if k < n else blocks[-1].end
    else:   # empty deck: after whatever content is left, before the whitespace in front of </deck>
        start, close = _deck_span(html)
        at = start + len(html[start:close].rstrip())
    eol = _eol(html)
    return html[:at] + eol + eol + indent + _with_eol(source, eol) + html[at:]


def apply(html, slides, ops):
    """html with ops applied. Raises EditError if slides (ids in DOM order) do not match the file."""
    return _apply(html, slides, ops)[0]


def _summary(counts, attrs):
    """'Moved 1 slide, 2 slides to the backup' style text.

    counts maps moved/inserted/deleted/replaced/renamed to a number of slides, attrs
    maps (name, value, on the deck) to the number of changed slides (unused for the
    deck); value is None for a removed attribute, True for a bare one, else a string.
    The wording says what the talk now does, not which attribute moved."""
    def n(c):
        return f"{c} slide" + ("" if c == 1 else "s")
    out = [f"{word} {n(c)}" for word, c in counts.items() if c]
    if not out and not attrs:
        out = [f"moved {n(0)}"]
    for (name, value, deck), c in attrs.items():
        out.append(_attr_phrase(name, value, deck, n(c)))
    text = ", ".join(x for x in out if x)
    return text[0].upper() + text[1:] if text else "Nothing changed"


def _attr_phrase(name, value, deck, slides):
    """One phrase for a changed attribute, see _summary."""
    off = value is None
    if deck:
        if name == "progress":
            return "progress bar off" if off else "progress bar on"
        if name == "font":
            return "font: Inter" if off else f"font: {value}"
        if name == "themes":
            return "themes: default" if off else f"themes: {value}"
        if name == "theme":
            return ""   # written together with themes, which says it all
        if name == "skin":
            return "skin: slate (default)" if off else f"skin: {value}"
        if name == "footer":
            return "footer removed" if off else "footer set"
        if name == "speed":
            return "speed: default" if off else f"speed: {value} ms"
        return f"{name} removed from the deck" if off else (f"{name} on the deck" if value is True else f'{name}="{value}" on the deck')
    if name == "hidden":
        return f"{slides} back into the talk" if off else f"{slides} to the backup"
    if name == "bare":
        return f"footer shown on {slides}" if off else f"footer hidden on {slides}"
    if name == "texture":
        return f"texture off on {slides}" if off else (f"texture on {slides}" if value is True else f'texture="{value}" on {slides}')
    if name in ("transition", "layout", "type"):
        return f"{name} default on {slides}" if off else f'{name}="{value}" on {slides}'
    return f"{name} removed from {slides}" if off else (f"{name} on {slides}" if value is True else f'{name}="{value}" on {slides}')


def _apply(html, slides, ops):
    """(new html, summary text, slide count afterwards)."""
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
    counts = dict.fromkeys(("moved", "inserted", "deleted", "replaced", "renamed"), 0)
    attrs, out = {}, html
    for op in parsed:
        kind = op["op"]
        before = [b.id for b in blocks]
        expect = before   # ids in order after the op; None: same multiset (move)
        if kind == "move":
            i, j, k = op["i"], op["j"], op["to"]
            if not blocks:
                apply_move([], i, j, k)   # raises: nothing to move
            out = _move_text(out, blocks, i, j, k)
            if not i <= k <= j + 1:
                counts["moved"] += j - i + 1
            expect = None
        elif kind == "set-attr" and op.get("deck"):
            s, e = _deck_tag(out)
            new = set_attr(out[s:e], op["name"], op["value"])
            if new != out[s:e]:
                out = out[:s] + new + out[e:]
                v = op["value"]
                key = (op["name"].lower(), None if v in (None, False) else v, True)
                attrs[key] = 1
        elif kind == "set-attr":
            i, j, name, value = op["i"], op["j"], op["name"], op["value"]
            if name.lower() == "id":
                _check_range(kind, i, j, len(blocks))
                new_id = value if isinstance(value, str) else ""
                _check_unique(kind, new_id, blocks, skip=i)
                expect = before[:i] + [new_id] + before[i + 1:]
            out, changed = _set_attr_text(out, blocks, i, j, name, value)
            if changed and name.lower() == "id":
                counts["renamed"] += 1
            elif changed:
                key = (name.lower(), None if value is None or value is False else value, False)
                attrs[key] = attrs.get(key, 0) + changed
        elif kind == "replace":
            i = op["i"]
            _check_range(kind, i, i, len(blocks))
            _check_unique(kind, op["id"], blocks, skip=i)
            b = blocks[i]
            cur = out[b.open:b.end]
            text = op["source"] if op["source"] == cur else _with_eol(op["source"], _eol(cur if "\n" in cur else out))
            if cur != text:
                out = out[:b.open] + text + out[b.end:]
                counts["replaced"] += 1
            expect = before[:i] + [op["id"]] + before[i + 1:]
        elif kind == "insert":
            _check_unique(kind, op["id"], blocks)
            out = _insert_text(out, blocks, op["to"], op["source"])
            counts["inserted"] += 1
            expect = before[:op["to"]] + [op["id"]] + before[op["to"]:]
        else:   # delete
            i, j = op["i"], op["j"]
            _check_range(kind, i, j, len(blocks))
            for b in reversed(blocks[i:j + 1]):
                out = out[:b.start] + out[b.end:]
            counts["deleted"] += j - i + 1
            expect = before[:i] + before[j + 1:]
        blocks = slide_blocks(out)
        now = [b.id for b in blocks]
        if (now != expect) if expect is not None else (sorted(now) != sorted(before)):
            raise EditError(f"Internal error: {kind} changed the slide structure, nothing written.", 500)
    return out, _summary(counts, attrs), len(blocks)


def _rev(html):
    """Revision of a file content: sha1 hex digest of its utf-8 bytes."""
    return hashlib.sha1(html.encode("utf-8")).hexdigest()


def state(html):
    """{"rev", "deck", "slides"} of a file content, as GET ?file= and POST answer it."""
    s, e = _deck_tag(html)
    return {"rev": _rev(html), "deck": html[s:e],
            "slides": [{"id": b.id, "source": html[b.open:b.end]} for b in slide_blocks(html)]}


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
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)
            if "file" not in query:
                return 200, {"writable": True, "version": VERSION}
            with open(_resolve(root, query["file"][0]), encoding="utf-8", newline="") as f:
                html = f.read()
            return 200, {"writable": True, "version": VERSION, **state(html)}
        if method != "POST":
            raise EditError(f"Method {method} not allowed.", 405)
        data = _json_body(body or b"")
        target = _resolve(root, data.get("file"))
        with open(target, encoding="utf-8", newline="") as f:
            old = f.read()
        rev = data.get("rev")
        if rev is not None and not isinstance(rev, str):
            raise EditError("rev must be a string.")
        if rev is not None and rev != _rev(old):
            raise EditError("The file changed on disk since the page was loaded: reload the page.", 409)
        new, summary, total = _apply(old, data.get("slides"), data.get("ops", []))
        if new == old:
            return 200, {"ok": True, "message": f"Nothing changed, {target.name} unchanged.", **state(old)}
        with open(target.with_name(target.name + ".bak"), "w", encoding="utf-8", newline="") as f:
            f.write(old)
        tmp = target.with_name(target.name + ".tmp")
        with open(tmp, "w", encoding="utf-8", newline="") as f:
            f.write(new)
        os.replace(tmp, target)
        written = f"{total} slide" + ("" if total == 1 else "s")
        return 200, {"ok": True, "message": f"{summary}, {written} written to {target.name}.", **state(new)}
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
