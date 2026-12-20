# Mixxer

Mixxer is a desktop editor for osu!standard skins. Keep the hitcircles you like, borrow a cursor from another skin and tweak the hitsounds until they feel right. You can try the mix on a beatmap before exporting it as a new `.osk`.

Mixxer works offline and saves your changes to a new skin.

## Download and update

[Windows x64 installer (.exe)](https://github.com/b9rnardo/Mixxer/releases/latest/download/Mixxer-Windows-x64-setup.exe) · [macOS Apple silicon (.app.tar.gz)](https://github.com/b9rnardo/Mixxer/releases/latest/download/Mixxer-macOS-arm64.app.tar.gz) · [All releases](https://github.com/b9rnardo/Mixxer/releases)

On Windows, run the installer. On Mac, unpack the archive and move Mixxer to Applications. The updater verifies signatures from Mixxer. These builds do not have Windows Authenticode signing or Apple notarization.

Each time you open Mixxer, it checks GitHub Releases in the background. When a newer build is available for your platform, **update to** appears in the title bar with the version number. Export any work you want to keep before confirming **update and restart**. You can cancel and keep editing. If you’re offline, Mixxer skips the check until the next launch.

## Open your osu! Skins folder

Click **open folder** and select the `Skins` directory inside osu!. Each skin appears under its folder name, even if two skins have the same name in `skin.ini`. You can also open a single skin folder. Mixxer reads files from disk as needed, so keep the folders in place while editing.

Right-click an element in **mix**, **hitsounds** or **colors** and choose **Show in folder**. Mixxer selects the original files in Finder or File Explorer, including both resolutions when available. If you switched the source, the menu follows that skin. **Show .osk in folder** selects the source archive for packaged skins.

In **export**, choose **export all .osk** and pick a destination to save each loaded skin folder as a separate archive. Mixxer adds a number to existing filenames and keeps your current edits separate. Use **export .osk** for the edited mix.

## Make your first mix

1. Drop a couple of `.osk` files or skin folders into Mixxer. The first skin becomes your base. If you don’t have any handy, click **try two demo skins**.
2. Open **mix** and find **cursor**. Pick another skin from the menu next to the category to swap the cursor and its trail together. If you’re using the demos, try the **sea glass** cursor on **violet hour**.
3. Open **preview** and switch between **original** and **edited**. Playback stays at the same point so you can see the difference.
4. In **export**, give your mix a name and choose **export .osk** or **save folder**. Pick a new destination for the result.

**Export before you close Mixxer or switch base skins.** Edits live in memory, and choosing a different base starts a fresh mix.

## Editing your skin

### Swap a whole category or just one file

Expand a category in **mix** to pick a source for each item. For example, if you like the new cursor but prefer the old trail, change just `cursortrail` back to your base skin.

The numbers next to a skin tell you how many files match. If you see `3/5`, Mixxer replaces three items and leaves the other two alone. A **mixed** category can contain items from different skins or items you’ve left out.

- Check several items to edit them together. The inspector shows the settings for the item in focus.
- When you search, changes apply only to the results. Clear the search before using **reset category** to reset everything in that group.
- **Reset color** keeps your choice of source. **Reset selection** also undoes source changes.

### Adjust hitsounds

In **hitsounds**, you can lower the pitch of a clap without slowing it down, then switch between the original and edited clips to hear the difference. Pitch is in semitones and speed is a percentage of the original tempo. Both controls work on individual sounds or whole categories.

You’ll find slider samples from the normal, soft and drum sets together under **sliders**.

### Recolor images

In **colors**, select one or more images. The picker starts on the main color of the selected image. Pick a new hue or paste a hex code like `#83F6D8`. Mixxer shifts the other colors by the same angle. For example, you can turn a red cursor blue and keep its white center, dark outline and soft glow.

The hex code sets the hue. Leave **saturation** and **lightness** at zero to keep the original shading. Choosing gray removes saturation. A grayscale image has no hue to shift, but you can still adjust its lightness.

### Design hitcircles and numbers

To borrow an existing set of numbers, open **defaults** inside **mix**. Mixxer finds the digits even when the skin uses a custom `HitCirclePrefix`.

To draw your own, open **defaults** in the sidebar. Choose an installed font, use **load font** to open a font file or click **generate defaults** to try the suggested font. Adjust the height, spacing, fill, gradient and drop shadow. Click any slider value to type an exact number. Press Enter to apply it or Escape to cancel.

Check **9**, **10** and **11** together to see how the spacing changes when a second digit appears. Mixxer calculates `HitCircleOverlap` for you. **Restore skin digits** brings back the digits you had before generating a set.

In **hitcircles**, compare circles and slider starts across three modes.

| Mode | What changes |
| --- | --- |
| **original** | Keeps the current layers. Use this if your skin is already converted. |
| **insta-fade** | Draws the circle and overlay into the digits and makes the separate layers transparent. |
| **triple stack** | Draws the same layers into the digits while keeping the separate circle and overlay visible. |

Both conversions use a single combo color. Slider starts use the same circle as regular hits. You can use dots instead of numbers when you’re not generating custom digits.

### Edit skin.ini

Use **skin.ini** to change the skin name, combo and interface colors, cursor behavior, slider settings and digit overlaps. The name carries over to **export**. Mixxer preserves other sections, including Mania.

### Try it in gameplay

Playback starts at the first kiai section with playable objects. On maps without kiai, you’ll see the approach to the first note. Click **random map** to try a different pattern, click the playfield to pause or drag the playhead to revisit a section.

Preview starts muted. Use the speaker button or drag the volume slider from 0 to 100%. Switching maps keeps your volume and pause settings. Preview volume only affects playback in Mixxer.

The [15 preview maps](#preview-beatmaps) work offline. Mixxer includes only the compressed `.osu` files, so you’ll hear your skin’s hitsounds without the song or custom map samples. Maps never go into your exported skin.

### Clean up before exporting

In **cleanup**, check the files you want to leave out. **Select suggested** picks out common extras like design files, fonts, archives and shortcuts. Review the list before exporting, especially if your skin uses custom folders or filenames.

In **extras**, choose **missing only** to fill gaps in the SD files or **replace SD** to rebuild them all from `@2x.png` images. Both options keep the HD originals. **Optimize PNG** uses lossless compression and keeps a new file only if it’s smaller.

In **cut x50 / x100 animation**, choose **after frame 8** or **after frame 12**. Mixxer repeats frame 0 through the selected frame, then ends the sequence with a transparent 1×1 PNG. It uses the unnumbered PNG when frame 0 is missing. This applies to `hit50`, `hit100` and `hit100k` in each available resolution. Missing images are skipped. Leave it **off** to keep the original animations.

**Check sizes** shows the unpacked size, PNG savings and how many hit types were cut. The final `.osk` size also depends on ZIP compression.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Undo | `Cmd/Ctrl + Z` |
| Redo | `Cmd/Ctrl + Shift + Z` |
| Play or pause | `Space` |
| Step back or forward 100 ms | `←` or `→` |
| Step back or forward one second | `Shift + ←` or `Shift + →` |

## Preview beatmaps

These maps come from [Beatconnect’s ranked osu!standard results above 6.7★](https://beatconnect.io/?q=stars%3E6.7&m=std), sorted by relevance on December 20, 2026. Each link opens the highest-rated standard difficulty in its set. The list includes the first 15 sets whose `.osu` files matched Beatconnect’s checksums. Ratings can change over time.

| Beatmap | Difficulty | Set creator | Stars |
| --- | --- | --- | ---: |
| [Ne Obliviscaris – Of The Leper Butterflies](https://osu.ppy.sh/beatmapsets/2601695#osu/5840774) | Pierrot | Messmer | 8.79★ |
| [rejection – Signal feat. Such](https://osu.ppy.sh/beatmapsets/1980216#osu/4111828) | Clarity Pool | Fyuni | 7.60★ |
| [Camellia – This Future (we didn't expect)](https://osu.ppy.sh/beatmapsets/1174197#osu/5024509) | This Future (we couldn't predict) | Tolyan | 7.63★ |
| [Toby Fox – Sunset of Seven Suns](https://osu.ppy.sh/beatmapsets/2575708#osu/5736683) | The Field of Pink and Gold | Lightin | 7.27★ |
| [Kenshi Yonezu – RED OUT](https://osu.ppy.sh/beatmapsets/2233768#osu/5127786) | GET OUT, STEINWAY & SONS | Gegero | 6.71★ |
| [yax03 – RED ZONE](https://osu.ppy.sh/beatmapsets/2643336#osu/5964865) | X-11 | -Arko | 9.47★ |
| [sath4 – purple rain w/yax03](https://osu.ppy.sh/beatmapsets/2623426#osu/5891068) | C8H11NO2 | Mela Achichi | 6.95★ |
| [BlackY vs. cosMo@BousouP – Improvisation Colosseum](https://osu.ppy.sh/beatmapsets/2069403#osu/6043735) | Extravaganza | xLolicore- | 8.90★ |
| [F A K E S – Killing Time](https://osu.ppy.sh/beatmapsets/2654516#osu/6005238) | Entrophoria | DeviousPanda | 8.23★ |
| [Aoi Eir – I will...](https://osu.ppy.sh/beatmapsets/2521176#osu/5565451) | Reminiscience. | MovingDuck | 6.85★ |
| [Hayakore Tatsumi – NomaNomaYeah](https://osu.ppy.sh/beatmapsets/2650810#osu/5991796) | NomaNomatix | mizto | 7.32★ |
| [momone chinoi – memeism](https://osu.ppy.sh/beatmapsets/2436853#osu/5411215) | phten02's "dopa gaki" extra | nuinuinu | 7.06★ |
| [Chroma – Little Heart no Bouken](https://osu.ppy.sh/beatmapsets/2625484#osu/5922746) | Everlasting Eternity | Indicolite | 7.45★ |
| [Co shu Nie – asphyxia](https://osu.ppy.sh/beatmapsets/2209927#osu/4680951) | otshelnik | aishiteiru- | 7.96★ |
| [cosMo@BousouP feat. Hatsune Miku – Hatsune Miku no Shoushitsu](https://osu.ppy.sh/beatmapsets/2488150#osu/5464086) | THE END | litoluna | 8.33★ |

## Building from source

Mixxer uses Tauri 2, Rust, React and TypeScript. You’ll need Node.js 22.12 or newer, npm, Python 3, stable Rust, a C++ compiler, libclang and the [Tauri prerequisites for your platform](https://v2.tauri.app/start/prerequisites/). On macOS, install Xcode and its command-line tools.

### Run locally

Run these commands from the project root.

```sh
python3 scripts/preview_map.py
npm ci
npm run tauri dev
```

The beatmaps are a separate download. The Python script downloads them from osu!, verifies the SHA-256 checksums in [the map list](src/preview-maps.json) and compresses them into one archive. It reuses verified files on later runs. If you already have the maps, run `python3 scripts/preview_map.py /path/to/maps` with files named by difficulty ID, such as `5840774.osu`.

If your shell can’t find Cargo after installing Rust on macOS, run `source "$HOME/.cargo/env"`.

### Run the tests

The font tests need Arial, DejaVu Sans or Liberation Sans. To include gameplay rendering tests and save sample frames, set `MIXXER_PROOF_DIR` before running both suites. The Rust tests create the demo skin and chart that the frontend tests render.

```sh
export MIXXER_PROOF_DIR="$PWD/src-tauri/target/previews"
cargo test --manifest-path src-tauri/Cargo.toml
npm test
```

### Build a release

| Platform | Command | Output |
| --- | --- | --- |
| macOS | `npm run tauri build -- --bundles app` | `src-tauri/target/release/bundle/macos/Mixxer.app` |
| Windows | `npm run tauri build -- --bundles nsis` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

### Publish a signed update

Increment the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock` together. Push to `main` and wait for [Windows installer](https://github.com/b9rnardo/Mixxer/actions/workflows/windows.yml) to finish. From the same commit on an Apple silicon Mac, use the original Tauri updater key and the Windows run ID. Keep the private key outside the repository and back it up securely.

```sh
export TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/mixxer.key"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
npm run tauri build -- --bundles app --config '{"bundle":{"macOS":{"signingIdentity":"-"},"createUpdaterArtifacts":true}}'
version=$(node -p "require('./package.json').version")
gh run download "$RUN_ID" -n Mixxer-Windows-x64 -D "src-tauri/target/windows-$version"
python3 scripts/prepare_release.py "src-tauri/target/windows-$version/Mixxer_${version}_x64-setup.exe"
assets=src-tauri/target/release-assets
gh release create "v$version" --target "$(git rev-parse HEAD)" --draft --title "Mixxer $version" \
  "$assets/Mixxer-Windows-x64-setup.exe" "$assets/Mixxer-macOS-arm64.app.tar.gz" "$assets/latest.json"
```

Check both packages and publish the draft as the latest stable release. Only published releases with a newer version and a compatible entry in `latest.json` trigger the update button. Ordinary commits, drafts and development builds do not trigger an update.

## File support and technical notes

<details>
<summary>Skin folders, images and audio</summary>

Use a dedicated skin folder with a UTF-8 `skin.ini`. Mixxer skips hidden entries, macOS metadata and empty media files, including WAV and OGG files with no audio samples. Silent clips with actual samples and transparent PNGs stay in the skin. Mixxer converts paths to lowercase and includes other files unless you exclude them. Each skin can contain up to 15,000 files, with a limit of 96 MiB per file and 512 MiB in total.

Mixxer groups PNG and JPEG images by filename without the extension. For batch recoloring, Mixxer finds a dominant hue for each element, giving more weight to vivid, opaque pixels. The HD and SD versions share one hue rotation. Hue shifts preserve HSL saturation and lightness. All three controls leave opacity unchanged. SD conversion includes subfolders, respects cleanup exclusions and uses Catmull–Rom resampling with premultiplied alpha. [Oxipng](https://github.com/oxipng/oxipng) handles lossless PNG optimization.

For audio, use one format per sound name. Mixxer reads mono and stereo WAV, OGG, MP3 and FLAC at 8–192 kHz, up to 24 million decoded samples. It uses Symphonia and SoundTouch to produce 16-bit PCM WAV files for edited sounds. [SoundKit GSM](https://crates.io/crates/soundkit-gsm) handles mono Microsoft GSM WAV files. Stretching very short sounds can change the attack.

</details>

<details>
<summary>Fonts, digit spacing and circle conversion</summary>

Mixxer accepts TTF, OTF, TTC and OTC files up to 64 MiB with vector outlines for all ten digits. Imported fonts stay in memory for the session. Mixxer doesn’t install them or include them in the skin.

The generator draws at four times SD resolution and samples each SD and HD image separately. For regular digits, `HitCircleOverlap` equals twice the horizontal padding minus the requested spacing in SD pixels. Shadows add padding. If the skin shares a prefix with score or combo numbers, generated digits get their own path.

[Circle conversion](src-tauri/src/circles.rs) needs visible `hitcircle` and `hitcircleoverlay` PNGs. It scales both layers by 1.25, tints the circle, embeds both layers in digits 1–9 and makes zero transparent. The overlap becomes the full digit width so the circles line up. This can make two-digit numbers overlap. Triple stack also fills in missing slider starts.

</details>

<details>
<summary>Gameplay rendering and preview limits</summary>

[rosu-map](https://github.com/MaxOhn/rosu-map) reads timing, sample sets, difficulty and slider paths. Mixxer’s [timeline](src/timeline.ts) and [Canvas renderer](src/gameplay.ts) draw on a 512 × 384 playfield using the map’s approach rate and circle size. [osucad’s standard ruleset](https://github.com/minetoblend/osucad/tree/cd7736cceca7ca979436093416203f8a4e166866/packages/ruleset-osu/src) informed this implementation.

The preview favors HD textures, falls back to SD and ignores beatmap skin overrides. It can load up to 128 MiB of textures and 120 frames per animation. Mixxer doesn’t bundle the game’s default assets. Missing textures appear blank in layer previews, while gameplay can draw simple shapes or text in their place.

- Skins with `cursormiddle` use a continuous [cursor trail](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Skinning/Legacy/LegacyCursorTrail.cs). Other skins use separate trail images.
- [Followpoints](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Objects/Drawables/Connections/FollowPointConnection.cs) leave a slider at its final endpoint, including repeats. Their [animation](https://github.com/ppy/osu/blob/master/osu.Game/Skinning/LegacySkinExtensions.cs) loops once per second unless the skin specifies a frame rate.
- Autoplay shows 100.00% accuracy. Oversized percent textures shift the digits without drawing a visible symbol. The exported texture stays intact.
- Scores, judgments and spinner motion are approximate.

</details>

## Credits

Mixxer’s approach to swapping files and categories was inspired by [OsuSkinMixer](https://github.com/rednir/OsuSkinMixer). [osucad](https://github.com/minetoblend/osucad) helped shape the gameplay preview.

The digit editor and settings panel take cues from the [osu! Hitcircle Generator](https://corne2plum3.github.io/osu-hitcircle-generator.github.io/) and [Osuck’s skin.ini editor](https://skins.osuck.net/tools/skin.ini). The tools in **extras** draw on [optimized-hd2sd](https://github.com/breadles5/optimized-hd2sd) and [Pingo](https://css-ig.net/pingo).

Mixxer’s editor and demo skins are original. IBM Plex Mono comes from Fontsource. The app bundles SoundTouch for audio processing. Check third-party licenses before distributing a build.

### Skinning references

- The osu! wiki on [skin.ini](https://osu.ppy.sh/wiki/en/Skinning/skin.ini) and [font overlap](https://osu.ppy.sh/wiki/en/Skinning/skin.ini#%5Bfonts%5D)
- Skinship’s [insta-fade guide](https://skinship.xyz/guides/insta_fade_hc) and [triple stacking tutorial](https://skinship.redo.ac/tutorial/standard#triple-stacking)
- Community discussions on [stacking](https://www.reddit.com/r/OsuSkins/comments/1ctxpc4/) and [digit overlap](https://osu.ppy.sh/community/forums/topics/2106542)
- The osu! [legacy slider renderer](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Skinning/Legacy/LegacySliderBody.cs) and [legacy circle renderer](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Skinning/Legacy/LegacyMainCirclePiece.cs)
