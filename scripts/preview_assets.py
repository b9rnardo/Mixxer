"""Prepare local, preview and demo resources from a supplied legacy skin and font."""
from argparse import ArgumentParser
from pathlib import Path
from shutil import copyfile
from zipfile import ZipFile, ZIP_DEFLATED

parser = ArgumentParser(description=__doc__)
parser.add_argument("skin", type=Path)
parser.add_argument("font", type=Path)
args = parser.parse_args()
target = Path(__file__).resolve().parents[1] / "src-tauri" / "preview-assets"
target.mkdir(parents=True, exist_ok=True)
if args.font.read_bytes()[:4] not in (b"\0\1\0\0", b"OTTO"):
    raise SystemExit("Expected a TrueType or OpenType font.")

# Share one copy of the artwork and sounds between the preview and demo.
# Keep the supplied attribution alongside the demo's original files.
media = (".png", ".jpg", ".jpeg", ".wav", ".ogg", ".mp3", ".flac")
metadata = {"skin.ini", "readme.md", "readme.txt", "license.txt", "credits.txt"}
with ZipFile(args.skin) as archive, ZipFile(target / "legacy.tmp", "w", ZIP_DEFLATED) as output:
    total = 0
    for info in archive.infolist():
        name = info.filename.lower()
        if "/" in name or "\\" in name or name.startswith("."):
            continue
        if not name.endswith(media) and name not in metadata:
            continue
        total += info.file_size
        if total > 64 * 1024 * 1024 or name in output.NameToInfo:
            raise SystemExit("Unexpected preview archive contents.")
        output.writestr(name, archive.read(info))
    if not any(name.endswith(media) for name in output.namelist()):
        raise SystemExit("No compatible preview assets found.")
    print(f"Prepared {len(output.namelist())} demo files.")
(target / "legacy.tmp").replace(target / "legacy.zip")
copyfile(args.font, target / "Aller.ttf")
