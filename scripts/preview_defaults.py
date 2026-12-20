"""Extract only the offline score and gameplay samples from a supplied legacy skin."""
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

parser = ArgumentParser(description=__doc__)
parser.add_argument("skin", type=Path)
args = parser.parse_args()
target = Path(__file__).resolve().parents[1] / "src-tauri" / "preview-defaults.zip"
glyphs = [*'0123456789', 'dot', 'percent', 'x']
sounds = ['hitnormal', 'hitwhistle', 'hitfinish', 'hitclap', 'slidertick']
names = [f"score-{glyph}@2x.png" for glyph in glyphs]
names += [f"{bank}-{sound}.wav" for bank in ("normal", "soft", "drum") for sound in sounds]
with ZipFile(args.skin) as source, ZipFile(target.with_suffix(".tmp"), "w") as dest:
    entries = {item.filename.lower(): item for item in source.infolist()}
    for name in [*names, 'readme.md']:
        item = entries[name]
        if item.file_size > 1024 * 1024:
            raise SystemExit(f"Unexpected file size for {name}")
        dest.writestr(ZipInfo(name), source.read(item), compress_type=ZIP_DEFLATED)
target.with_suffix(".tmp").replace(target)
