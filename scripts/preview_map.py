"""Bundle only the pinned osu!standard difficulty files for offline preview."""
import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from sys import argv
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri/maps/preview.zip"


def main():
    charts = json.loads((ROOT / "src/preview-maps.json").read_text(encoding="utf8"))
    cache = {}
    if TARGET.exists():
        with ZipFile(TARGET) as previous:
            cache = {name: previous.read(name) for name in previous.namelist()}
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        for chart in charts:
            name = f"{chart['id']}.osu"
            data = cache.get(name, b"")
            if sha256(data).hexdigest() != chart["sha256"]:
                if len(argv) > 1:
                    data = (Path(argv[1]) / name).read_bytes()
                else:
                    with urlopen(f"https://osu.ppy.sh/osu/{chart['id']}", timeout=45) as response:
                        data = response.read(1024 * 1024)
                if sha256(data).hexdigest() != chart["sha256"]:
                    raise SystemExit(f"Missing or changed difficulty {name}.")
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED, compresslevel=9)
    TARGET.parent.mkdir(exist_ok=True)
    if not TARGET.exists() or TARGET.read_bytes() != output.getvalue():
        TARGET.write_bytes(output.getvalue())
    print(f"Verified {len(charts)} difficulties ({output.tell():,} bytes).")


if __name__ == "__main__":
    main()
