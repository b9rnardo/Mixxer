# mixxer build and release guide

[local setup](../README.md#building-from-source)

## offline preview

`src-tauri/preview-defaults.zip` contains the score images, gameplay samples and original readme from the supplied legacy skin. it is included in every build. to rebuild it from the same archive, run `python3 scripts/preview_defaults.py "/path/to/Unknown.osk"`. the preview uses these assets only for missing files.

## local preview resources

to include a legacy skin and aller font in a local build, run this before starting the dev server or building the app.

```sh
python3 scripts/preview_assets.py "/path/to/Unknown.osk" "/path/to/Aller.ttf"
```

the script copies the font and packs the legacy skin’s images, sounds and credits for the **osu! default** demo and gameplay preview under `src-tauri/preview-assets/`. this folder is ignored by git. the app works without the original downloads once built. a checkout without this folder uses the two original demos, the offline preview assets and built-in drawing and text fallbacks.

## run the tests

the font tests need arial, dejavu sans or liberation sans. to include gameplay rendering tests and save sample frames, set `MIXXER_PROOF_DIR` before running both suites. the rust tests create the demo skin and chart that the frontend tests render.

```sh
export MIXXER_PROOF_DIR="$PWD/src-tauri/target/previews"
cargo test --manifest-path src-tauri/Cargo.toml
npm test
```

## build a release

| platform | command | output |
| --- | --- | --- |
| macos | `npm run tauri build -- --bundles app` | `src-tauri/target/release/bundle/macos/Mixxer.app` |
| windows | `npm run tauri build -- --bundles nsis` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| windows x64 portable | `npm run tauri build -- --no-bundle --features portable` | `src-tauri/target/release/mixxer.exe` |

the windows workflow builds the installer first, then builds the portable executable and launches it in an empty folder before installing mixxer. keep both executables together in the downloaded artifact. the release script signs them separately and assigns the portable executable its own `windows-x86_64-portable` update target.

## publish a signed update

increment the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock` together. push to `main` and wait for [windows installer and portable](https://github.com/b9rnardo/mixxer/actions/workflows/windows.yml) to finish. from the same commit on an apple silicon mac, use the original tauri updater key and set `RUN_ID` to the windows run id. keep the private key outside the repository and back it up securely.

```sh
export TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/mixxer.key"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
npm run tauri build -- --bundles app --config '{"bundle":{"macOS":{"signingIdentity":"-"},"createUpdaterArtifacts":true}}'
version=$(node -p "require('./package.json').version")
gh run download "$RUN_ID" -n Mixxer-Windows-x64 -D "src-tauri/target/windows-$version"
python3 scripts/prepare_release.py "src-tauri/target/windows-$version/Mixxer_${version}_x64-setup.exe"
assets=src-tauri/target/release-assets
gh release create "v$version" --target "$(git rev-parse HEAD)" --draft --title "Mixxer $version" \
  "$assets/Mixxer-Windows-x64-setup.exe" "$assets/Mixxer-Windows-x64-portable.exe" \
  "$assets/Mixxer-Windows-x64-portable.exe.sig" "$assets/Mixxer-macOS-arm64.app.tar.gz" "$assets/latest.json"
```

check both packages and publish the draft as the latest stable release. only published releases with a newer version and a compatible entry in `latest.json` trigger the update button. ordinary commits, drafts and development builds do not trigger an update.
