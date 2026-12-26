"""Cuts fixed fonts from Allo's variable file and joins Maple Mono's two Latin files. Run by fonts.sh."""

import shutil
import sys
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

allo, maple, out = map(Path, sys.argv[1:])

ROUNDNESS = 50
# Allo's optical size: its default for text, and its largest for scores and titles.
CUTS = {"Text": 14, "Display": 32}
WEIGHTS = {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700}
MONO_WEIGHTS = ["Regular", "Medium", "SemiBold"]

# Every Latin letter with its accents, so any player's or manager's name is in one face, plus the marks figures use.
# Another script (or an emoji in a team's name) falls back to the system's font, as it would have anyway.
LATIN = [
    *range(0x20, 0x7F), *range(0xA0, 0x250), *range(0x2B0, 0x370), *range(0x1E00, 0x1F00), *range(0x2000, 0x2070),
    *range(0x2070, 0x20A0), *range(0x20A0, 0x20D0), *range(0x2100, 0x2150), *range(0x2150, 0x2200),
    0x2212, 0x2215, 0x2219, 0x221E, 0x2248, 0x2260, 0x2264, 0x2265, 0x25CF, 0x25CB, 0x2713, 0x2717,
]
ASCII = [*range(0x20, 0x7F), 0x2013, 0x2019, 0x2212]


def subset(font, unicodes, drop=()):
    options = Options()
    options.hinting = False  # iOS ignores it
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.layout_features = [tag for tag in features(font) if tag not in drop]
    cutter = Subsetter(options)
    cutter.populate(unicodes=unicodes)
    cutter.subset(font)


def features(font):
    return sorted({r.FeatureTag for table in ("GSUB", "GPOS") if table in font
                   for r in font[table].table.FeatureList.FeatureRecord})


def name(font, family, style, weight):
    """One family per cut, with iOS finding each face by its PostScript name, such as AlloText-SemiBold."""
    basic = style in ("Regular", "Bold")
    post = f"{family.replace(' ', '')}-{style}"
    names = font["name"]
    keep = {n.nameID: n.toUnicode() for n in names.names if n.nameID in (0, 5, 7, 8, 9, 11, 12, 13, 14)}
    names.names = []
    keep |= {
        1: family if basic else f"{family} {style}", 2: style if basic else "Regular", 3: post, 4: f"{family} {style}",
        6: post,
    }
    if not basic:
        keep |= {16: family, 17: style}
    for id, text in sorted(keep.items()):
        names.setName(text, id, 3, 1, 0x409)
    font["OS/2"].usWeightClass = weight
    font["OS/2"].fsSelection = (font["OS/2"].fsSelection & ~0b1100001) | (0b100000 if style == "Bold" else 0b1000000 if style == "Regular" else 0)
    font["head"].macStyle = 1 if style == "Bold" else 0
    if "STAT" in font:
        del font["STAT"]
    return post


def save(font, post):
    font.flavor = None
    font["head"].modified = font["head"].created
    font.recalcTimestamp = False
    path = out / f"{post}.ttf"
    font.save(path)
    check(path, post)


def check(path, post):
    font = TTFont(path)
    cmap = font.getBestCmap()
    width = lambda g: font["hmtx"][g][0]
    digits = [cmap[ord(d)] for d in "0123456789"]
    if post.startswith("Allo"):
        # monospacedDigit() asks for tnum: every digit it gives has to be one width.
        gsub = font["GSUB"].table
        swaps = {}
        for record in gsub.FeatureList.FeatureRecord:
            if record.FeatureTag == "tnum":
                for i in record.Feature.LookupListIndex:
                    for table in gsub.LookupList.Lookup[i].SubTable:
                        swaps |= getattr(getattr(table, "ExtSubTable", table), "mapping", {})
        digits = [swaps.get(d, d) for d in digits]
    assert len({width(d) for d in digits}) == 1, f"{post}'s tabular digits differ in width"
    assert "fvar" not in font and font["name"].getDebugName(6) == post
    needed = "−+.,%<>" if "Round" in post else "ÀéñöçšžłőŞțẾ−–…’→≥%<>"
    missing = [c for c in needed if ord(c) not in cmap]
    assert not missing, f"{post} is missing {missing}"
    print(f"{post}: {path.stat().st_size / 1024:.0f} KB, {len(cmap)} characters, "
          f"family {font['name'].getBestFamilyName()}, digits {width(digits[0])}/{font['head'].unitsPerEm}")


def cut_allo(post_family, size, style, roundness, unicodes):
    font = TTFont(allo / "fonts/webfonts/AlloVariable.woff2", recalcTimestamp=False)
    font = instantiateVariableFont(font, {"opsz": size, "wght": WEIGHTS[style], "ROND": roundness})
    subset(font, unicodes)
    save(font, name(font, post_family, style, WEIGHTS[style]))


for old in out.glob("*.ttf"):
    old.unlink()
for cut, size in CUTS.items():
    for style in WEIGHTS:
        cut_allo(f"Allo {cut}", size, style, ROUNDNESS, LATIN)
# The other two ends of the roundness range, for the gallery's taste page only.
for roundness in (0, 100):
    cut_allo(f"Allo Text Round {roundness}", CUTS["Text"], "Regular", roundness, ASCII)
    cut_allo(f"Allo Display Round {roundness}", CUTS["Display"], "SemiBold", roundness, ASCII)

for style in MONO_WEIGHTS:
    weight = WEIGHTS[style]
    files = [maple / f"files/maple-mono-{part}-{weight}-normal.woff2" for part in ("latin", "extra")]
    font = Merger().merge([str(f) for f in files])
    # calt draws "->" and ">=" as one sign: figures stay as they're written.
    subset(font, LATIN, drop=("calt",))
    font["head"].created = TTFont(files[0])["head"].created
    save(font, name(font, "Maple Mono", style, weight))

shutil.copy(allo / "OFL.txt", out / "OFL-Allo.txt")
shutil.copy(maple / "LICENSE", out / "OFL-MapleMono.txt")
