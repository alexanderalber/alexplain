"""Prüft engine/pptx_import.py an einer selbst gebauten PowerPoint-Datei.

    python tests/pptx_selftest.py

Baut examples/pptx/quelle.pptx (Wasserkreislauf, frei erfunden) von Hand als
OOXML, übernimmt sie nach examples/pptx/ und prüft das Ergebnis. Die .pptx
enthält absichtlich alles, was der Import können soll: Titel und Aufzählung als
Platzhalter, Standardformen mit Stellwerten, eigene Pfade mit Bögen, Gruppen mit
Skalierung, Drehung, Spiegelung, Pfeilspitzen, Strichmuster, Verlauf, Bild mit
Zuschnitt, Tabelle, Diagramm, Notizen, Animation und einen Morph-Übergang.
Nur Standardbibliothek. Ansehen: python examples/pptx/serve.py, dann /examples/pptx/pptx-quelle.html.
"""
import pathlib
import re
import struct
import sys
import zipfile
import zlib

REPO = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "engine"))
import pptx_import  # noqa: E402

DECK = REPO / "examples" / "pptx"
SOURCE = DECK / "quelle.pptx"

NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"')
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
CT = "application/vnd.openxmlformats-officedocument"
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
EMU = 6350          # ein Folienpixel (1920 breit) in EMU


def rels(items):
    return (XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(f'<Relationship Id="{i}" Type="{t}" Target="{target}"/>' for i, t, target in items)
            + "</Relationships>")


def png(w, h):
    """Ein kleines PNG: waagrechter Verlauf von Blau nach Grün (ein „Foto“)."""
    raw = b"".join(b"\0" + bytes(v for x in range(w) for v in (40, 80 + 150 * x // w, 200 - 120 * x // w)) for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def xfrm(x, y, w, h, rot=0, flip="", ch=None):
    a = f' rot="{int(rot * 60000)}"' if rot else ""
    a += ' flipH="1"' if "h" in flip else ""
    a += ' flipV="1"' if "v" in flip else ""
    inner = f'<a:off x="{x * EMU}" y="{y * EMU}"/><a:ext cx="{w * EMU}" cy="{h * EMU}"/>'
    if ch:
        inner += f'<a:chOff x="{ch[0] * EMU}" y="{ch[1] * EMU}"/><a:chExt cx="{ch[2] * EMU}" cy="{ch[3] * EMU}"/>'
    return f"<a:xfrm{a}>{inner}</a:xfrm>"


def solid(color):
    if color is None:
        return "<a:noFill/>"
    if color.startswith("#"):
        return f'<a:solidFill><a:srgbClr val="{color[1:]}"/></a:solidFill>'
    name, _, mod = color.partition(":")
    mods = f'<a:lumMod val="{mod}"/>' if mod else ""
    return f'<a:solidFill><a:schemeClr val="{name}">{mods}</a:schemeClr></a:solidFill>'


def line(color, w=3, dash=None, head=None, tail=None):
    if color is None:
        return "<a:ln><a:noFill/></a:ln>"
    d = f'<a:prstDash val="{dash}"/>' if dash else ""
    h = f'<a:headEnd type="{head}"/>' if head else ""
    t = f'<a:tailEnd type="{tail}" w="med" len="med"/>' if tail else ""
    return f'<a:ln w="{int(w * EMU)}">{solid(color)}{d}{h}{t}</a:ln>'


def text(paras, anchor="ctr", size=18, wrap=True, color=None):
    """paras: Liste von (Text, Ausrichtung) oder Text."""
    out = []
    for p in paras:
        t, algn = (p, "ctr") if isinstance(p, str) else p
        c = solid(color) if color else ""
        out.append(f'<a:p><a:pPr algn="{algn}"/><a:r><a:rPr lang="de-DE" sz="{size * 100}">{c}</a:rPr>'
                   f"<a:t>{t}</a:t></a:r></a:p>")
    w = "" if wrap else ' wrap="none"'
    return f'<p:txBody><a:bodyPr anchor="{anchor}"{w}/><a:lstStyle/>{"".join(out)}</p:txBody>'


class Slide:
    def __init__(self):
        self.items, self.id, self.rels = [], 2, []

    def nid(self):
        self.id += 1
        return self.id

    def sp(self, name, box, geom="rect", fill=None, ln=None, txt="", adj=None, cust=None, rot=0, flip="", style=False):
        g = cust or ('<a:prstGeom prst="' + geom + '"><a:avLst>'
                     + "".join(f'<a:gd name="{k}" fmla="val {v}"/>' for k, v in (adj or {}).items()) + "</a:avLst></a:prstGeom>")
        st = ('<p:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="50000"/></a:schemeClr></a:lnRef>'
              '<a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef>'
              '<a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style>') if style else ""
        fill_xml = "" if style and fill is None else solid(fill)
        ln_xml = "" if style and ln is None else (ln if ln and ln.startswith("<a:ln") else line(ln))
        return (f'<p:sp><p:nvSpPr><p:cNvPr id="{self.nid()}" name="{name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
                f"<p:spPr>{xfrm(*box, rot=rot, flip=flip)}{g}{fill_xml}{ln_xml}</p:spPr>{st}{txt}</p:sp>")

    def cxn(self, name, box, ln, flip=""):
        return (f'<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="{self.nid()}" name="{name}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>'
                f'<p:spPr>{xfrm(*box, flip=flip)}<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom>{ln}</p:spPr></p:cxnSp>')

    def group(self, name, box, ch, inner):
        return (f'<p:grpSp><p:nvGrpSpPr><p:cNvPr id="{self.nid()}" name="{name}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
                f"<p:grpSpPr>{xfrm(*box, ch=ch)}</p:grpSpPr>{''.join(inner)}</p:grpSp>")

    def ph(self, typ, paras, idx=None):
        i = f' idx="{idx}"' if idx is not None else ""
        t = "" if typ == "body" else f' type="{typ}"'
        body = "".join(f'<a:p><a:pPr lvl="{lvl}"/><a:r><a:rPr lang="de-DE"/><a:t>{s}</a:t></a:r></a:p>' for s, lvl in paras)
        return (f'<p:sp><p:nvSpPr><p:cNvPr id="{self.nid()}" name="{typ} {self.id}"/><p:cNvSpPr/><p:nvPr><p:ph{t}{i}/></p:nvPr>'
                f"</p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>{body}</p:txBody></p:sp>")

    def pic(self, name, box, rid, crop=None):
        c = f'<a:srcRect l="{crop[0]}" t="{crop[1]}" r="{crop[2]}" b="{crop[3]}"/>' if crop else ""
        return (f'<p:pic><p:nvPicPr><p:cNvPr id="{self.nid()}" name="{name}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>'
                f'<p:blipFill><a:blip r:embed="{rid}"/>{c}<a:stretch><a:fillRect/></a:stretch></p:blipFill>'
                f'<p:spPr>{xfrm(*box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')

    def frame(self, name, box, data):
        x, y, w, h = box
        return (f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{self.nid()}" name="{name}"/><p:cNvGraphicFramePr/><p:nvPr/>'
                f'</p:nvGraphicFramePr><p:xfrm><a:off x="{x * EMU}" y="{y * EMU}"/><a:ext cx="{w * EMU}" cy="{h * EMU}"/></p:xfrm>'
                f"<a:graphic>{data}</a:graphic></p:graphicFrame>")


# Eigener Pfad: Berg mit runder Kuppe (Bogen) und Welle (Bézier), in einem 400×300-Raster.
MOUNTAIN = ('<a:custGeom><a:avLst/><a:gdLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="400" h="300">'
            '<a:moveTo><a:pt x="0" y="300"/></a:moveTo><a:lnTo><a:pt x="170" y="60"/></a:lnTo>'
            '<a:arcTo wR="40" hR="40" stAng="10800000" swAng="10800000"/>'
            '<a:lnTo><a:pt x="400" y="300"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>')
WAVE = ('<a:custGeom><a:avLst/><a:gdLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="600" h="100" fill="none">'
        '<a:moveTo><a:pt x="0" y="50"/></a:moveTo>'
        '<a:cubicBezTo><a:pt x="100" y="0"/><a:pt x="200" y="100"/><a:pt x="300" y="50"/></a:cubicBezTo>'
        '<a:cubicBezTo><a:pt x="400" y="0"/><a:pt x="500" y="100"/><a:pt x="600" y="50"/></a:cubicBezTo>'
        '</a:path></a:pathLst></a:custGeom>')
GRADIENT = ('<a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="accent1"/></a:gs>'
            '<a:gs pos="100000"><a:schemeClr val="bg1"><a:alpha val="0"/></a:schemeClr></a:gs></a:gsLst>'
            '<a:lin ang="5400000"/></a:gradFill>')


def cycle(s, sun):
    """Die Zeichnung des Wasserkreislaufs; sun = (x, y, d) der Sonne."""
    return [
        s.sp("!!Sonne", (sun[0], sun[1], sun[2], sun[2]), "ellipse", fill="accent1", ln=None),
        s.sp("Wolke", (820, 220, 360, 200), "cloud", fill=None, ln="tx1", txt=text(["Wolke"], size=20)),
        s.sp("Berg", (1280, 480, 400, 300), cust=MOUNTAIN, fill="tx1:50000", ln="tx1"),
        s.sp("Meer", (180, 820, 600, 100), cust=WAVE, fill=None, ln=line("accent1", 4)),
        s.sp("Verdunstung", (330, 520, 380, 120), "upArrow", fill=None, ln="accent1", adj={"adj1": 40000}, rot=90,
             txt=text(["Verdunstung"], size=18, color="accent1")),
        s.cxn("Regen", (1180, 420, 160, 180), line("tx1", 3, dash="dash", tail="triangle")),
        s.cxn("Abfluss", (780, 860, 480, 0), line("tx1", 3, head="oval", tail="stealth"), flip="h"),
        s.group("Legende", (1500, 900, 300, 60), (0, 0, 600, 120), [
            s.sp("Legende Kasten", (0, 0, 120, 120), "rect", fill="accent2", ln=None),
            s.sp("Legende Text", (140, 0, 460, 120), "rect", fill=None, ln=None,
                 txt=text([("Sonne treibt an", "l")], anchor="ctr", size=14, wrap=False, color="#A6A6A6")),
        ]),
        s.sp("Himmel", (0, 0, 1920, 140), "rect", fill=None, ln=None) .replace("<a:noFill/>", GRADIENT, 1),
        s.sp("Kasten mit Stil", (1560, 200, 220, 120), "roundRect", style=True, txt=text(["Stil"], size=18)),
        s.sp("Würfel", (1640, 520, 160, 160), "cube", fill="bg1", ln="tx1", flip="h"),
    ]


def slide_xml(inner, extra=""):
    tree = ('<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
            '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/>'
            f'<a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>{"".join(inner)}</p:spTree>')
    return (XML + f'<p:sld {NS}><p:cSld>{tree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>{extra}</p:sld>')


MORPH = ('<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
         '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">'
         '<p:transition spd="slow"><p159:morph option="byObject"/></p:transition></mc:Choice>'
         '<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>')
ANIMATION = ('<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
             '<p:par><p:cTn id="2" presetID="10" presetClass="entr" fill="hold" nodeType="clickEffect"/></p:par>'
             '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>')
TABLE = ('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/>'
         '<a:tblGrid><a:gridCol w="1905000"/><a:gridCol w="1905000"/></a:tblGrid>'
         + "".join('<a:tr h="370840">' + "".join(f'<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE"/><a:t>{c}</a:t>'
                                                  '</a:r></a:p></a:txBody><a:tcPr/></a:tc>' for c in row) + "</a:tr>"
                   for row in (("Speicher", "Anteil in %"), ("Ozeane", "96,5"), ("Eis", "1,7"), ("Grundwasser", "1,7")))
         + "</a:tbl></a:graphicData>")
CHART_REF = ('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
             '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId3"/></a:graphicData>')


def chart_xml():
    months = ["Jan", "Feb", "Mär", "Apr"]
    rain = [60, 52, 48, 55]
    cat = "".join(f'<c:pt idx="{i}"><c:v>{m}</c:v></c:pt>' for i, m in enumerate(months))
    val = "".join(f'<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>' for i, v in enumerate(rain))
    return (XML + '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea><c:barChart>'
            '<c:barDir val="col"/><c:ser><c:idx val="0"/><c:order val="0"/>'
            '<c:tx><c:strRef><c:f>Tabelle1!$B$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Niederschlag in mm</c:v></c:pt></c:strCache></c:strRef></c:tx>'
            f'<c:cat><c:strRef><c:f>Tabelle1!$A$2:$A$5</c:f><c:strCache><c:ptCount val="4"/>{cat}</c:strCache></c:strRef></c:cat>'
            f'<c:val><c:numRef><c:f>Tabelle1!$B$2:$B$5</c:f><c:numCache><c:ptCount val="4"/>{val}</c:numCache></c:numRef></c:val>'
            '</c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>')


def theme_xml():
    colors = [("dk1", "1E2A30"), ("lt1", "FFFFFF"), ("dk2", "1B1E23"), ("lt2", "E7E6E6"),
              ("accent1", "4472C4"), ("accent2", "ED7D31"), ("accent3", "A5A5A5"), ("accent4", "FFC000"),
              ("accent5", "5B9BD5"), ("accent6", "70AD47"), ("hlink", "0563C1"), ("folHlink", "954F72")]
    clr = "".join(f'<a:{n}><a:srgbClr val="{v}"/></a:{n}>' for n, v in colors)
    font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>'
    fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
    ln_ = '<a:ln w="{w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:miter lim="800000"/></a:ln>'
    effect = '<a:effectStyle><a:effectLst/></a:effectStyle>'
    return (XML + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Test">'
            f'<a:themeElements><a:clrScheme name="Office">{clr}</a:clrScheme>'
            f'<a:fontScheme name="Test"><a:majorFont>{font}</a:majorFont><a:minorFont>{font}</a:minorFont></a:fontScheme>'
            f'<a:fmtScheme name="Test"><a:fillStyleLst>{fill * 3}</a:fillStyleLst>'
            f'<a:lnStyleLst>{ln_.format(w=6350)}{ln_.format(w=12700)}{ln_.format(w=19050)}</a:lnStyleLst>'
            f'<a:effectStyleLst>{effect * 3}</a:effectStyleLst><a:bgFillStyleLst>{fill * 3}</a:bgFillStyleLst></a:fmtScheme>'
            '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>')


def master_xml():
    ph = lambda typ, box: (f'<p:sp><p:nvSpPr><p:cNvPr id="{2 if typ == "title" else 3}" name="{typ}"/><p:cNvSpPr/>'
                           f'<p:nvPr><p:ph type="{typ}"{"" if typ == "title" else " idx=\"1\""}/></p:nvPr></p:nvSpPr>'
                           f'<p:spPr>{xfrm(*box)}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>')
    tree = ('<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
            + ph("title", (120, 60, 1680, 180)) + ph("body", (120, 280, 1680, 700)) + "</p:spTree>")
    lvl = lambda n, sz, bu: (f'<a:lvl{n}pPr marL="{342900 * n}" indent="-342900">{bu}<a:defRPr sz="{sz}">'
                             '<a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl{n}pPr>').replace("{n}", str(n))
    styles = ('<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:buNone/><a:defRPr sz="4000"><a:solidFill><a:schemeClr val="tx1"/>'
              '</a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>'
              + lvl(1, 2800, '<a:buChar char="•"/>') + lvl(2, 2400, '<a:buChar char="–"/>')
              + '</p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles>')
    clr_map = ('bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" '
               'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"')
    bg = '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>'
    return (XML + f'<p:sldMaster {NS}><p:cSld>{bg}{tree}</p:cSld><p:clrMap {clr_map}/>'
            '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' + styles + "</p:sldMaster>")


def build(path):
    """Die Testdatei: dunkle Vorlage (bg1 = dk1), Akzent aus dem Office-Standard, eine Farbe von Hand."""
    slides = []
    s = Slide()
    slides.append((slide_xml([s.ph("ctrTitle", [("Der Wasserkreislauf", 0)]), s.ph("subTitle", [("Ein Beispiel für den Import", 0)], 1)]), [], ""))
    s = Slide()
    slides.append((slide_xml([s.ph("title", [("Kreislauf", 0)])] + cycle(s, (160, 180, 180))), [], "Die Sonne verdunstet Wasser.\nZweite Zeile der Notizen."))
    s = Slide()
    slides.append((slide_xml([s.ph("title", [("Kreislauf", 0)])] + cycle(s, (1600, 60, 120)), MORPH + ANIMATION), [], ""))
    s = Slide()
    slides.append((slide_xml([s.ph("title", [("Speicher", 0)]), s.ph("body", [("Ozeane", 0), ("Salzwasser", 1), ("Eis und Schnee", 0), ("Grundwasser", 0)], 1)]), [], ""))
    s = Slide()
    slides.append((slide_xml([s.pic("Foto", (0, 0, 1920, 1080), "rId2")]), [("rId2", "image", "../media/image1.png")], ""))
    s = Slide()
    slides.append((slide_xml([s.ph("title", [("Zahlen", 0)]), s.frame("Tabelle 1", (120, 300, 600, 240), TABLE),
                              s.frame("Diagramm 1", (900, 300, 800, 500), CHART_REF),
                              s.pic("Ausschnitt", (120, 640, 400, 300), "rId2", crop=(25000, 0, 25000, 0))]),
                   [("rId2", "image", "../media/image1.png"), ("rId3", "chart", "../charts/chart1.xml")], ""))
    n = len(slides)
    z = zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED)

    def put(name, data):
        # Feste Zeitstempel: dieselbe Datei bei jedem Lauf, kein Rauschen im Repo.
        info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, data)
    ct = [f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="{CT}.presentationml.slide+xml"/>' for i in range(1, n + 1)]
    ct += [f'<Override PartName="/ppt/notesSlides/notesSlide{i}.xml" ContentType="{CT}.presentationml.notesSlide+xml"/>'
           for i, sl in enumerate(slides, 1) if sl[2]]
    put("[Content_Types].xml", XML +
               '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
               '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
               f'<Override PartName="/ppt/presentation.xml" ContentType="{CT}.presentationml.presentation.main+xml"/>'
               f'<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="{CT}.presentationml.slideMaster+xml"/>'
               f'<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="{CT}.presentationml.slideLayout+xml"/>'
               f'<Override PartName="/ppt/theme/theme1.xml" ContentType="{CT}.theme+xml"/>'
               f'<Override PartName="/ppt/charts/chart1.xml" ContentType="{CT}.drawingml.chart+xml"/>'
               + "".join(ct) + "</Types>")
    put("_rels/.rels", rels([("rId1", f"{REL}/officeDocument", "ppt/presentation.xml")]))
    ids = "".join(f'<p:sldId id="{255 + i}" r:id="rId{i + 2}"/>' for i in range(1, n + 1))
    put("ppt/presentation.xml", XML + f'<p:presentation {NS}>'
               '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
               f'<p:sldIdLst>{ids}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>'
               '<p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>')
    put("ppt/_rels/presentation.xml.rels", rels(
        [("rId1", f"{REL}/slideMaster", "slideMasters/slideMaster1.xml"), ("rId2", f"{REL}/theme", "theme/theme1.xml")]
        + [(f"rId{i + 2}", f"{REL}/slide", f"slides/slide{i}.xml") for i in range(1, n + 1)]))
    put("ppt/theme/theme1.xml", theme_xml())
    put("ppt/slideMasters/slideMaster1.xml", master_xml())
    put("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels(
        [("rId1", f"{REL}/slideLayout", "../slideLayouts/slideLayout1.xml"), ("rId2", f"{REL}/theme", "../theme/theme1.xml")]))
    put("ppt/slideLayouts/slideLayout1.xml", XML + f'<p:sldLayout {NS} type="obj" preserve="1"><p:cSld name="Titel und Inhalt">'
               '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>'
               '</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>')
    put("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([("rId1", f"{REL}/slideMaster", "../slideMasters/slideMaster1.xml")]))
    put("ppt/charts/chart1.xml", chart_xml())
    put("ppt/media/image1.png", png(160, 90))
    for i, (xml, extra, notes) in enumerate(slides, 1):
        put(f"ppt/slides/slide{i}.xml", xml)
        items = [("rId1", f"{REL}/slideLayout", "../slideLayouts/slideLayout1.xml")]
        items += [(rid, f"{REL}/{kind}", target) for rid, kind, target in extra]
        if notes:
            items.append(("rId9", f"{REL}/notesSlide", f"../notesSlides/notesSlide{i}.xml"))
            paras = "".join(f"<a:p><a:r><a:t>{t}</a:t></a:r></a:p>" for t in notes.split("\n"))
            put(f"ppt/notesSlides/notesSlide{i}.xml", XML + f'<p:notes {NS}><p:cSld><p:spTree>'
                       '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
                       '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notizen"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>'
                       f'<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>{paras}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>')
            put(f"ppt/notesSlides/_rels/notesSlide{i}.xml.rels", rels([("rId1", f"{REL}/slide", f"../slides/slide{i}.xml")]))
        put(f"ppt/slides/_rels/slide{i}.xml.rels", rels(items))
    z.close()


# --- Prüfungen ----------------------------------------------------------------

failed = 0


def check(name, ok, extra=""):
    global failed
    print(("ok   " if ok else "FAIL ") + name + (f"  ({extra})" if extra and not ok else ""))
    failed += not ok


def slide(page, n):
    m = re.search(rf'<slide id="pptx-{n}"[^>]*>(.*?)</slide>', page, re.S)
    return m.group(0) if m else ""


def main():
    for stream in (sys.stdout, sys.stderr):
        if not stream.isatty():
            stream.reconfigure(encoding="utf-8", line_buffering=True)
    DECK.mkdir(parents=True, exist_ok=True)
    build(SOURCE)
    out, numbers, notes, report, media = pptx_import.convert(SOURCE, DECK)
    page = out.read_text(encoding="utf-8")
    s1, s2, s3, s4, s5, s6 = (slide(page, n) for n in range(1, 7))

    check("alle Folien übernommen", numbers == [1, 2, 3, 4, 5, 6] and all((s1, s2, s3, s4, s5, s6)))
    check("keine festen Farben", not re.search(r"#[0-9a-fA-F]{6}\b(?![^<]*-->)", re.sub(r"<!--.*?-->", "", page, flags=re.S)))
    check("Titelfolie: <h2>", "<h2" in s1 and "Der Wasserkreislauf" in s1)
    check("Titel als <h1>", re.search(r"<h1[^>]*>Kreislauf</h1>", s2) is not None)
    check("Zeichnung als SVG mit at und viewBox", re.search(r'<svg at="[\d ]+" viewBox="[\d ]+"', s2) is not None)
    check("Hintergrund (bg1) wird --ax-bg, Vordergrund (tx1) --ax-line", re.search(r"<!-- Würfel -->\s*<path[^>]*fill:var\(--ax-bg\)", s2) is not None
          and "stroke:var(--ax-line)" in s2)
    check("halbe Helligkeit wird --ax-muted", re.search(r"<!-- Berg -->\s*<path[^>]*fill:var\(--ax-muted\)", s2) is not None)
    check("häufigste bunte Farbe wird Akzent", "fill:var(--ax-accent)" in s2)
    check("Wolke ist eine Standardform mit Bögen (C-Kurven)", re.search(r"<!-- Wolke -->\s*<path[^>]* d=\"M[^\"]*C", s2) is not None)
    check("eigener Pfad mit Bogen", re.search(r"<!-- Berg -->\s*<path[^>]* d=\"M[^\"]*L[^\"]*C[^\"]*Z", s2) is not None)
    check("offene Welle ohne Füllung", re.search(r"<!-- Meer -->\s*<path[^>]* d=\"[^\"]*\" style=\"fill:none;stroke:var\(--ax-accent\)", s2) is not None)
    check("Strichmuster", "stroke-dasharray" in s2)
    check("Pfeilspitzen an Verbindern", all(k in s2 for k in ('morph="regen-ende"', 'morph="abfluss-anfang"', 'morph="abfluss-ende"')))
    check("Gruppe als <g> mit Kommentar", "<g><!-- Legende -->" in s2)
    check("Text in Formen als foreignObject", "<foreignObject" in s2 and ">Wolke<" in s2)
    check("gedrehte Form: Text gedreht", re.search(r'<foreignObject[^>]*transform="rotate\(90', s2) is not None)
    check("Verlauf als linearGradient mit Variablen", re.search(r'<linearGradient id="pptx2-v\d+"[^>]*><stop[^>]*var\(--ax-', s2) is not None)
    check("grauer Text wird .muted", 'class="muted"' in s2)
    check("Stilverweis (p:style) ergibt Füllung", re.search(r"<!-- Kasten mit Stil -->\s*<path[^>]* d=\"[^\"]*\" style=\"fill:var", s2) is not None)
    check("Würfel mit abgedunkelter Seite", "brightness(" in s2)
    check("Notizen als Kommentar", "Notizen: Die Sonne verdunstet Wasser." in page)
    check("Morph: gleichnamige Formen auf beiden Folien", 'morph="sonne"' in s2 and 'morph="sonne"' in s3
          and 'morph="titel"' in s3)
    check("Morph nur mit PowerPoint-Übergang Morphen", 'morph=' not in s4 and 'morph=' not in s1)
    check("Animation gemeldet", "Animationseffekte" in page)
    check("Textplatzhalter als verschachtelte Liste", re.search(r"<ul><li>Ozeane<ul><li>Salzwasser</li></ul></li><li>Eis", s4) is not None)
    check("Bild über die ganze Folie: <img at>, nicht randlos", 'layout="full"' not in s5
          and '<img src="assets/pptx-quelle/image1.png" at="0 0 1920 1080">' in s5 and 'randlos (mit Anschnitt) layout="full"' in page)
    check("Bild kopiert", (DECK / "assets" / "pptx-quelle" / "image1.png").exists())
    check("Tabelle als <table> mit Kopfzeile", "<th>Speicher</th>" in s6 and "<td>96,5</td>" in s6)
    csv = DECK / "assets" / "pptx-quelle" / "diagramm-6-1.csv"
    check("Diagrammdaten als CSV", csv.exists() and csv.read_text(encoding="utf-8").splitlines()[:2]
          == ["kategorie,Niederschlag in mm", "Jan,60"])
    check("Zuschnitt als verschachteltes SVG", 'viewBox="0.2500 0.0000 0.5000 1.0000"' in s6)
    check("Bericht nennt Farbzuordnung", any("--ax-accent" in r for r in report))

    # Einpassen im Browser (nur mit Chrome/Edge): verkleinert höchstens, Seite bleibt gültig
    n = pptx_import.fit_text(out, DECK)
    if n is None:
        print("--   Einpassen übersprungen: kein Chrome/Edge")
    else:
        fitted = out.read_text(encoding="utf-8")
        sizes = [float(x) for x in re.findall(r'<foreignObject style="font-size:([\d.]+)em"', fitted)]
        check("Einpassen: Größen gültig, Zahl der Textfelder gleich", fitted.count("<foreignObject") == page.count("<foreignObject")
              and all(0.2 < x < 3 for x in sizes))

    # Geometrie: Formeln der Standardformen und Bögen
    defn = pptx_import.PRESETS["rightArrow"]
    paths, rect = pptx_import.build_geometry(defn, 1000, 400, {})
    xs = [p[0] for sub in paths[0]["subs"] for seg in sub for p in seg[1:]]
    check("rightArrow füllt die Box", abs(min(xs)) < 1e-6 and abs(max(xs) - 1000) < 1e-6)
    segs, end = pptx_import.arc_points(100, 50, 50, 50, 10800000, 10800000)
    check("Halbkreis-Bogen endet gegenüber", abs(end[0] - 200) < 1e-6 and abs(end[1] - 50) < 1e-6, str(end))
    segs, end = pptx_import.arc_points(200, 100, 200, 100, 0, 5400000)
    check("Ellipsenbogen mit sichtbaren Winkeln", abs(end[0]) < 1e-6 and abs(end[1] - 200) < 1e-6, str(end))
    for name in pptx_import.PRESETS:
        if name.startswith("_"):
            continue
        try:
            pptx_import.build_geometry(pptx_import.PRESETS[name], 1000, 600, {})
        except Exception as e:     # noqa: BLE001
            check(f"Standardform {name} lässt sich berechnen", False, repr(e))
            break
    else:
        check(f"alle {len(pptx_import.PRESETS) - 1} Standardformen lassen sich berechnen", True)

    print(f"{'Alles gut' if not failed else f'{failed} Fehler'}. Ansehen: python examples/pptx/serve.py, dann /examples/pptx/pptx-quelle.html")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
