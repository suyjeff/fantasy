"""Cuts MonoLisa, which the app's figures are set in, down to what figures need, with a zero that has no dot in it.

MonoLisa is bought, and this repository is public: neither the files it reads nor those it writes may be committed (.gitignore
has them). Without them the app sets its figures in Allo.

  pip install fonttools==4.69.1
  python3 ios/scripts/monolisa.py <folder with MonoLisa-Regular.ttf, -Medium and -Bold> [--secret]

--secret prints them as the GitHub Actions secret MONOLISA, which .github/workflows/ios.yml unpacks, in place of writing them."""

import base64
import io
import sys
import tarfile
from pathlib import Path

from fontTools import subset
from fontTools.pens.areaPen import AreaPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent.parent / 'Packages/Design/Sources/Design/Resources/Fonts'
TEXT = ''.join(map(chr, range(0x20, 0x7F))) + '\u00a0±×–—−…▲▼'


def cut(path: Path) -> bytes:
    font = TTFont(path)
    plain_zero(font)
    options = subset.Options(hinting=False, layout_features=[], name_IDs=[1, 2, 3, 4, 6], notdef_outline=True)
    cutter = subset.Subsetter(options)
    cutter.populate(text=TEXT)
    cutter.subset(font)
    # Named as the app asks for it, whatever the family calls this weight.
    for record in font['name'].names:
        if record.nameID == 6:
            record.string = path.stem.split('MonoLisa-')[-1].join(['MonoLisa-', ''])
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def plain_zero(font: TTFont) -> None:
    """Leaves out the smallest of the zero's three outlines."""
    glyphs = font.getGlyphSet()
    name = font.getBestCmap()[ord('0')]
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    outlines, one = [], []
    for step in pen.value:
        one.append(step)
        if step[0] in ('closePath', 'endPath'):
            outlines.append(one)
            one = []

    def size(outline):
        area = AreaPen()
        for op, args in outline:
            getattr(area, op)(*args)
        return abs(area.value)

    assert len(outlines) == 3, f'the zero has {len(outlines)} outlines'
    outlines.remove(min(outlines, key=size))
    new = TTGlyphPen(None)
    for outline in outlines:
        for op, args in outline:
            getattr(new, op)(*args)
    font['glyf'][name] = new.glyph()


def main() -> None:
    folder = Path(sys.argv[1])
    files = {}
    for weight in ('Regular', 'Medium', 'Bold'):
        [path] = folder.glob(f'*MonoLisa-{weight}.ttf')
        files[f'MonoLisa-{weight}.ttf'] = cut(path)
    if '--secret' in sys.argv:
        packed = io.BytesIO()
        with tarfile.open(fileobj=packed, mode='w:xz') as tar:
            for name, data in files.items():
                info = tarfile.TarInfo(name)
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
        print(base64.b64encode(packed.getvalue()).decode())
        return
    for name, data in files.items():
        (OUT / name).write_bytes(data)
        print(name, len(data))


main()
