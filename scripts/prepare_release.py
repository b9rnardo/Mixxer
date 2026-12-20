"""Stage the macOS and Windows updater assets locally, without publishing."""
import json
import os
import plistlib
import shutil
import subprocess
from pathlib import Path
from sys import argv

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri/target"
MAC = TARGET / "release/bundle/macos"
OUT = TARGET / "release-assets"
CONFIG = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text())
VERSION = CONFIG["version"]
BASE = f"https://github.com/b9rnardo/Mixxer/releases/download/v{VERSION}"


def main():
    if len(argv) != 2:
        raise SystemExit("Usage: python3 scripts/prepare_release.py PATH_TO_NSIS_EXE")
    installer = Path(argv[1])
    if installer.name != f"Mixxer_{VERSION}_x64-setup.exe":
        raise SystemExit("Expected the Windows x64 installer for this version.")
    app = MAC / "Mixxer.app"
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if info["CFBundleShortVersionString"] != VERSION:
        raise SystemExit("macOS app version mismatch.")
    subprocess.run(["lipo", "-verify_arch", "arm64", app / "Contents/MacOS/mixxer"], check=True)
    subprocess.run(["codesign", "--verify", "--strict", app], check=True)
    OUT.mkdir(exist_ok=True)
    windows = OUT / "Mixxer-Windows-x64-setup.exe"
    mac = OUT / "Mixxer-macOS-arm64.app.tar.gz"
    shutil.copyfile(installer, windows)
    shutil.copyfile(MAC / "Mixxer.app.tar.gz", mac)
    shutil.copyfile(MAC / "Mixxer.app.tar.gz.sig", str(mac) + ".sig")
    env = os.environ.copy()
    # The build command accepts a file path in TAURI_SIGNING_PRIVATE_KEY.
    # The standalone signer uses a separate variable for file paths.
    key = env.get("TAURI_SIGNING_PRIVATE_KEY", "")
    if key.startswith("/"):
        env["TAURI_SIGNING_PRIVATE_KEY_PATH"] = env.pop("TAURI_SIGNING_PRIVATE_KEY")
    env.setdefault("TAURI_SIGNING_PRIVATE_KEY_PASSWORD", "")
    subprocess.run(
        [ROOT / "node_modules/.bin/tauri", "signer", "sign", "--app-version", VERSION, windows],
        cwd=ROOT, env=env, check=True,
    )
    platforms = {}
    for target, asset in [("windows-x86_64", windows), ("darwin-aarch64", mac)]:
        platforms[target] = {
            "url": f"{BASE}/{asset.name}",
            "signature": Path(str(asset) + ".sig").read_text().strip(),
        }
    manifest = {"version": VERSION, "platforms": platforms}
    (OUT / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Staged v{VERSION} in {OUT}")


if __name__ == "__main__":
    main()
