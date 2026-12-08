"""Build the website's name faces (web/src/lib/profile-color.ts NAME_FONTS) as TTFs iOS can load.

The website ships them as woff2 subsets from fontsource (latin and cyrillic apart; most are
variable). iOS reads neither woff2 nor a face split across files, so each face is pinned to the
weight the website sets, its two subsets merged into one font, and renamed GRAMName-<slug>.

    python make-name-fonts.py <fonts-src> <output-dir>

Needs fonttools and brotli. A face that fails is reported and skipped: the app then draws that
name in the closest system face, as before.
"""
from __future__ import annotations

import os
import sys
import tempfile

from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# slug: (fontsource file prefix, weight the website sets in NAME_FONTS, or None for static)
FACES = {
    "literata": ("literata", 650),
    "comfortaa": ("comfortaa", 700),
    "pixel": ("pixelify-sans", 600),
    "unbounded": ("unbounded", 700),
    "caveat": ("caveat", 700),
    "stalinist": ("stalinist-one", None),
    "wetpaint": ("rubik-wet-paint", None),
}


def subset(src: str, prefix: str, script: str, weight: int | None, scratch: str) -> str:
    name = f"{prefix}-{script}-{'wght' if weight else '400'}-normal.woff2"
    font = TTFont(os.path.join(src, name))
    font.flavor = None
    if "fvar" in font:
        axis = next(a for a in font["fvar"].axes if a.axisTag == "wght")
        pinned = max(axis.minValue, min(axis.maxValue, weight or axis.defaultValue))
        font = instancer.instantiateVariableFont(font, {"wght": pinned})
    path = os.path.join(scratch, f"{prefix}-{script}.ttf")
    font.save(path)
    return path


def rename(font: TTFont, slug: str) -> None:
    family = f"GRAM Name {slug}"
    postscript = f"GRAMName-{slug}"
    table = font["name"]
    table.names = [record for record in table.names if record.nameID not in (1, 2, 3, 4, 6, 16, 17)]
    for name_id, value in ((1, family), (2, "Regular"), (3, postscript), (4, family), (6, postscript)):
        table.setName(value, name_id, 3, 1, 0x409)
        table.setName(value, name_id, 1, 0, 0)


def main() -> int:
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    failures = 0
    with tempfile.TemporaryDirectory() as scratch:
        for slug, (prefix, weight) in FACES.items():
            try:
                parts = [subset(src, prefix, script, weight, scratch) for script in ("latin", "cyrillic")]
                merged = Merger().merge(parts)
                rename(merged, slug)
                target = os.path.join(out, f"name_{slug}.ttf")
                merged.save(target)
                print(f"name font {slug}: {os.path.getsize(target)} bytes")
            except Exception as error:  # noqa: BLE001 - one face must not stop the others
                failures += 1
                print(f"name font {slug} skipped: {type(error).__name__}: {error}")
    return 0 if failures < len(FACES) else 1


if __name__ == "__main__":
    sys.exit(main())
