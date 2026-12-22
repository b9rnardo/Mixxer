# mixxer

mixxer is a desktop editor for osu!standard skins. keep the hitcircles you like, borrow a cursor from another skin and tweak the hitsounds until they feel right. you can try the mix on a beatmap before exporting it as a new `.osk`.

mixxer works offline and saves your changes to a new skin.

## download and update

[windows x64 installer (.exe)](https://github.com/b9rnardo/mixxer/releases/latest/download/mixxer-windows-x64-setup.exe) · [windows x64 portable (.exe)](https://github.com/b9rnardo/mixxer/releases/latest/download/mixxer-windows-x64-portable.exe) · [macos apple silicon (.app.tar.gz)](https://github.com/b9rnardo/mixxer/releases/latest/download/mixxer-macos-arm64.app.tar.gz) · [all releases](https://github.com/b9rnardo/mixxer/releases)

on windows, run the installer or put the portable executable in a writable folder and open it directly. the portable build uses the [webview2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and keeps its settings and cache in `mixxer-data` next to the executable. close mixxer before moving the folder. updates replace the portable executable in place.

on mac, unpack the archive and move mixxer to applications. the updater verifies signatures from mixxer. these builds do not have windows authenticode signing or apple notarization.

each time you open mixxer, it checks github releases in the background. when a newer build is available for your platform, **update to** appears in the title bar with the version number. export any work you want to keep before confirming **update and restart**. you can cancel and keep editing. if you’re offline, mixxer skips the check until the next launch.

## open your osu! skins folder

click **open folder** and select the skins directory inside osu!. each skin appears under its folder name, even if two skins have the same name in `skin.ini`. you can also open a single skin folder. mixxer reads files from disk as needed, so keep the folders in place while editing.

the first few skins appear while the rest load. mixxer remembers the folder paths and keeps a local index of filenames and folder modification times. it checks the folders again at startup, reads each `skin.ini` and loads images and audio on demand. reopening a folder won’t add duplicate skins. **clear session** forgets the folders and clears the index. the original files stay in place.

right-click an element in **mix**, **hitsounds** or **colors** and choose **show in folder**. mixxer selects the original files in finder or file explorer, including both resolutions when available. if you switched the source, the menu follows that skin. **show .osk in folder** selects the source archive for packaged skins.

in **export**, choose **export all .osk** and pick a destination to save each loaded skin folder as a separate archive. mixxer adds a number to existing filenames and keeps your current edits separate. use **export .osk** for the edited mix.

## make your first mix

1. drop a couple of `.osk` files or skin folders into mixxer. after opening a folder, choose **start a mix** to pick a base or **new skin** to start from scratch. reopening mixxer restores the folder list and leaves the base unselected. if you don’t have any handy, click **try demo skins**. builds with the legacy skin include **osu! default** alongside **violet hour** and **sea glass**. select it in the sidebar as your base or pick it as the source for a single element.
2. open **mix** and find **cursor**. pick another skin from the menu next to the category to swap the cursor and its trail together. if you’re using the demos, try the **sea glass** cursor on **violet hour**.
3. open **preview** and switch between **original** and **edited**. playback stays at the same point so you can see the difference.
4. in **export**, give your mix a name and choose **export .osk** or **save folder**. pick a new destination for the result.

**export before you close mixxer or switch base skins.** edits live in memory, and choosing a different base starts a fresh mix.

## start from scratch

choose **new skin** to start with just a `skin.ini`. give your skin a name and enter the author. use **add files** or drop images and sounds into the window. keep the filenames osu! expects, like `cursor.png` and `normal-hitclap.wav`. add the sd and `@2x` versions of an element together so one batch doesn’t replace the other.

you can draw your own numbers in **defaults** or import other skins and pick individual elements in **mix**. your new skin stays selected as the base.

## editing your skin

categories start closed in **mix**, **hitsounds**, **colors** and **cleanup**. search in the first three sections to open matching groups. **mix** and **colors** share the same image groups. sounds live in **hitsounds**.

### swap a whole category or just one file

in **mix**, choose a source next to **gameplay** for a complete set of hit objects. open the arrow to change just one group, then open that group for individual files. the **hitcircle** group swaps the circle, overlay, numbers and their spacing. expand it and choose the **hitcircle** file to replace only the circle, keeping your current overlay, digits and spacing. **cursor** includes the trail and middle. expand the group to change a single part such as `cursortrail` or use **defaults** to change just the numbers. generated digits stay active until you restore the skin digits.

expand **song select** to swap the carousel, selection buttons, back button, mode indicators or menu layout separately. the main source changes the whole menu. button changes include their hover images. **mods** contains the individual modifier icons.

open **hud** for **score**, **combo** and **leaderboard numbers**. under **other modes**, expand **mania**, **taiko** or **catch** to edit that mode on its own. shared images appear once. the categories follow [rockroller’s list of skinnable files][asset-list] with separate groups for common edits such as approach circles and slider circles.

the element picker opens in **full view**. compare skins and click **use skin** to apply one, or switch to **compact view** for one-click selection. score, combo and defaults show zero through nine. song select shows a sample map with the skin’s menu graphics. the leaderboard uses your small silver ss badge for perfect hidden scores. if it’s missing, the preview uses the [default badge from the osu! wiki](https://github.com/ppy/osu-wiki/blob/master/wiki/Skinning/Interface/img/ranking-XH-small.png) offline and leaves it out of the export. **all images** shows the individual files. the sample loops animated back buttons. missing menu graphics use preview-only defaults and stay out of the export.

choosing a group replaces the entire set, even during a search. if the new skin has no overlay or a shorter animation, the old layers or extra frames are left out of your mix. each animation appears as one looping element in the list and source picker. changing its source replaces the entire sequence, including both resolutions and any static fallback. use **reset source** to return to the base, or undo to restore your previous mix.

- check several items and use **choose source** to change the selection. **mixed** means the group uses more than one skin.
- mixxer reads custom number and mania image paths from `skin.ini` so you can find them alongside the standard elements.
- in **colors**, source changes apply to matching items. **reset color** keeps your choice of source.

### adjust hitsounds

choose a source beside **gameplay hitsounds** to swap **normal**, **soft**, **drum**, **sliders** and **spinner** together. open the arrow to swap just one set or listen to individual sounds. missing sounds are omitted from the mix. menu clicks, combo breaks, countdowns, taiko and nightcore sounds stay separate.

in **hitsounds**, you can lower the pitch of a clap without slowing it down, then switch between the original and edited clips to hear the difference. pitch is in semitones and speed is a percentage of the original tempo. both controls work on individual sounds or whole categories.

you’ll find slider samples from the normal, soft and drum sets together under **sliders**.

### recolor images

in **colors**, select one or more images. the picker starts on the main color of the selected image. pick a new hue or paste a hex code like `#83f6d8`. mixxer shifts the other colors by the same angle. for example, you can turn a red cursor blue and keep its white center, dark outline and soft glow.

the hex code sets the hue. leave **saturation** and **lightness** at zero to keep the original shading. choosing gray removes saturation. a grayscale image has no hue to shift, but you can still adjust its lightness.

### design hitcircles and numbers

to borrow an existing set of numbers, open **mix** → **gameplay** → **defaults**. mixxer finds the digits even when the skin uses a custom digit prefix.

to draw your own, open **defaults** in the sidebar. choose an installed font, use **load font** to open a font file or click **generate defaults** to try the suggested font. adjust the height, spacing, fill, gradient and drop shadow. click any slider value to type an exact number. press enter to apply it or escape to cancel.

check **9**, **10** and **11** together to see how the spacing changes when a second digit appears. mixxer calculates the digit overlap for you. **restore skin digits** brings back the digits you had before generating a set.

in **hitcircles**, compare circles and slider starts across three modes.

| mode | what changes |
| --- | --- |
| **original** | keeps the current layers. use this if your skin is already converted. |
| **insta-fade** | draws the circle and overlay into the digits and makes the separate layers transparent. |
| **triple stack** | draws the same layers into the digits while keeping the separate circle and overlay visible. |

both conversions use a single combo color. slider starts use the same circle as regular hits. you can use dots instead of numbers when you’re not generating custom digits.

### edit skin.ini

use **skin.ini** to change the skin name, combo and interface colors, cursor behavior, slider settings and digit overlaps. the name carries over to **export**. mixxer preserves other sections, including mania.

### try it in gameplay

playback starts at the first kiai section with playable objects. on maps without kiai, you’ll see the approach to the first note. click **random map** to try a different pattern, click the playfield to pause or drag the playhead to revisit a section.

preview starts muted. use the speaker button or drag the volume slider from 0 to 100%. switching maps keeps your volume and pause settings. preview volume only affects playback in mixxer. missing hitsounds use the default sample from the matching normal, soft or drum set. a silent audio file stays silent.

in **preview**, choose **song select** to see the edited menu and **gameplay** to return to the map. song select uses the same preview as **full view**. skins below version 2.2 with a custom `menu-button-background` hide thumbnails and clip partial stars. version 1 skins with custom `selection-mods` use the older button positions. the sample map and leaderboard are fictional. fonts and some controls can differ from current osu!stable.

choose **results** to see a sample play with your skin. switch grades to check the large badges, including silver s and ss. compare **original** and **edited** without changing the grade. in **mix**, open the **results** source in **full view** to compare skins or choose **all images** to inspect individual files. missing images use the default artwork in the preview only. the map, scores and health graph are examples.

the [15 preview maps](#preview-beatmaps) work offline. mixxer includes only the compressed `.osu` files, so you’ll hear your skin’s hitsounds without the song or custom map samples. maps never go into your exported skin.

### clean up before exporting

in **cleanup**, check the files you want to leave out. unrecognized images from the base skin appear under **review manually**. mixxer checks the original `skin.ini` and edited font prefixes before listing files and again at export. unchecked files stay in the skin. **select all** and **deselect all** beside **review manually** affect only that group. **select suggested** picks out common extras like design files, fonts, archives and shortcuts. review the list before exporting, especially if your skin uses custom folders or filenames.

in **extras**, choose **missing only** to fill gaps in the sd files or **replace sd** to rebuild them all from `@2x.png` images. both options keep the hd originals. **optimize png** uses lossless compression and keeps a new file only if it’s smaller.

in **cut x50 / x100 animation**, choose **after frame 8** or **after frame 12**. mixxer repeats frame 0 through the selected frame, then ends the sequence with a transparent 1×1 png. it uses the unnumbered png when frame 0 is missing. this applies to `hit50`, `hit100` and `hit100k` in each available resolution. missing images are skipped. leave it **off** to keep the original animations.

**check sizes** shows the unpacked size, png savings and how many hit types were cut. the final `.osk` size also depends on zip compression.

## keyboard shortcuts

| action | shortcut |
| --- | --- |
| undo | `cmd/ctrl + z` |
| redo | `cmd/ctrl + shift + z` |
| play or pause | `space` |
| step back or forward 100 ms | `←` or `→` |
| step back or forward one second | `shift + ←` or `shift + →` |

## preview beatmaps

these maps come from [beatconnect’s ranked osu!standard results above 6.7★](https://beatconnect.io/?q=stars%3e6.7&m=std), sorted by relevance on december 20, 2026. each link opens the highest-rated standard difficulty in its set. the list includes the first 15 sets whose `.osu` files matched beatconnect’s checksums. ratings can change over time.

| beatmap | difficulty | set creator | stars |
| --- | --- | --- | ---: |
| [ne obliviscaris – of the leper butterflies](https://osu.ppy.sh/beatmapsets/2601695#osu/5840774) | pierrot | messmer | 8.79★ |
| [rejection – signal feat. such](https://osu.ppy.sh/beatmapsets/1980216#osu/4111828) | clarity pool | fyuni | 7.60★ |
| [camellia – this future (we didn't expect)](https://osu.ppy.sh/beatmapsets/1174197#osu/5024509) | this future (we couldn't predict) | tolyan | 7.63★ |
| [toby fox – sunset of seven suns](https://osu.ppy.sh/beatmapsets/2575708#osu/5736683) | the field of pink and gold | lightin | 7.27★ |
| [kenshi yonezu – red out](https://osu.ppy.sh/beatmapsets/2233768#osu/5127786) | get out, steinway & sons | gegero | 6.71★ |
| [yax03 – red zone](https://osu.ppy.sh/beatmapsets/2643336#osu/5964865) | x-11 | -arko | 9.47★ |
| [sath4 – purple rain w/yax03](https://osu.ppy.sh/beatmapsets/2623426#osu/5891068) | c8h11no2 | mela achichi | 6.95★ |
| [blacky vs. cosmo@bousoup – improvisation colosseum](https://osu.ppy.sh/beatmapsets/2069403#osu/6043735) | extravaganza | xlolicore- | 8.90★ |
| [f a k e s – killing time](https://osu.ppy.sh/beatmapsets/2654516#osu/6005238) | entrophoria | deviouspanda | 8.23★ |
| [aoi eir – i will...](https://osu.ppy.sh/beatmapsets/2521176#osu/5565451) | reminiscience. | movingduck | 6.85★ |
| [hayakore tatsumi – nomanomayeah](https://osu.ppy.sh/beatmapsets/2650810#osu/5991796) | nomanomatix | mizto | 7.32★ |
| [momone chinoi – memeism](https://osu.ppy.sh/beatmapsets/2436853#osu/5411215) | phten02's "dopa gaki" extra | nuinuinu | 7.06★ |
| [chroma – little heart no bouken](https://osu.ppy.sh/beatmapsets/2625484#osu/5922746) | everlasting eternity | indicolite | 7.45★ |
| [co shu nie – asphyxia](https://osu.ppy.sh/beatmapsets/2209927#osu/4680951) | otshelnik | aishiteiru- | 7.96★ |
| [cosmo@bousoup feat. hatsune miku – hatsune miku no shoushitsu](https://osu.ppy.sh/beatmapsets/2488150#osu/5464086) | the end | litoluna | 8.33★ |

## building from source

mixxer uses tauri 2, rust, react and typescript. you’ll need node.js 22.12 or newer, npm, python 3, stable rust, a c++ compiler, libclang and the [tauri prerequisites for your platform](https://v2.tauri.app/start/prerequisites/). on macos, install xcode and its command-line tools.

### run locally

run these commands from the project root.

```sh
python3 scripts/preview_map.py
npm ci
npm run tauri dev
```

the beatmaps are a separate download. the python script downloads them from osu!, verifies the sha-256 checksums in [the map list](src/preview-maps.json) and compresses them into one archive. it reuses verified files on later runs. if you already have the maps, run `python3 scripts/preview_map.py /path/to/maps` with files named by difficulty id, such as `5840774.osu`.

if your shell can’t find cargo after installing rust on macos, run `source ~/.cargo/env`.

### run the tests

the font tests need arial, dejavu sans or liberation sans. run both suites from the project root.

```sh
(cd src-tauri && cargo test)
npm test
```

see the [build and release guide](docs/build.md) for gameplay rendering tests, sample frames and signed updates.

### build a release

| platform | command | output |
| --- | --- | --- |
| macos | `npm run tauri build -- --bundles app` | `src-tauri/target/release/bundle/macos/*.app` |
| windows | `npm run tauri build -- --bundles nsis` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

## file support and technical notes

<details>
<summary>skin folders, images and audio</summary>

use a dedicated skin folder with a utf-8 `skin.ini`. mixxer skips hidden entries, macos metadata and empty media files, including wav and ogg files with no audio samples. silent clips with actual samples and transparent pngs stay in the skin. mixxer converts paths to lowercase and includes other files unless you exclude them. each skin can contain up to 15,000 files, with a limit of 96 mebibytes per file and 512 mebibytes in total.

mixxer groups png and jpeg images by filename without the extension. for batch recoloring, mixxer finds a dominant hue for each element, giving more weight to vivid, opaque pixels. the hd and sd versions share one hue rotation. hue shifts preserve hsl saturation and lightness. all three controls leave opacity unchanged. sd conversion includes subfolders, respects cleanup exclusions and uses catmull–rom resampling with premultiplied alpha. [oxipng](https://github.com/oxipng/oxipng) handles lossless png optimization.

for audio, use one format per sound name. mixxer reads mono and stereo wav, ogg, mp3 and flac at 8,000–192,000 hz, up to 24 million decoded samples. it uses symphonia and soundtouch to produce 16-bit pcm wav files for edited sounds. [soundkit gsm](https://crates.io/crates/soundkit-gsm) handles mono microsoft gsm wav files. stretching very short sounds can change the attack.

</details>

<details>
<summary>fonts, digit spacing and circle conversion</summary>

mixxer accepts ttf, otf, ttc and otc files up to 64 mebibytes with vector outlines for all ten digits. imported fonts stay in memory for the session. mixxer doesn’t install them or include them in the skin.

the generator draws at four times sd resolution and samples each sd and hd image separately. for regular digits, the overlap equals twice the horizontal padding minus the requested spacing in sd pixels. shadows add padding. if the skin shares a prefix with score or combo numbers, generated digits get their own path.

[circle conversion](src-tauri/src/circles.rs) needs visible `hitcircle` and `hitcircleoverlay` pngs. it scales both layers by 1.25, tints the circle, embeds both layers in digits 1–9 and makes zero transparent. the overlap becomes the full digit width so the circles line up. this can make two-digit numbers overlap. triple stack also fills in missing slider starts.

</details>

<details>
<summary>gameplay rendering and preview limits</summary>

[rosu-map](https://github.com/maxohn/rosu-map) reads timing, sample sets, difficulty and slider paths. mixxer’s [timeline](src/timeline.ts) and [canvas renderer](src/gameplay.ts) draw on a 512 × 384 playfield using the map’s approach rate and circle size. [osucad’s standard ruleset](https://github.com/minetoblend/osucad/tree/cd7736cceca7ca979436093416203f8a4e166866/packages/ruleset-osu/src) informed this implementation.

the preview favors hd textures, falls back to sd and ignores beatmap skin overrides. it can load up to 128 mebibytes of textures and 120 frames per animation. every build includes the legacy score digits, symbols and gameplay hitsounds for offline preview. a local preview pack can fill in other missing images. an existing sd image takes priority over a default hd image, including transparent layers. the preview keeps custom animation sequences together. these fallbacks stay out of your exports unless you explicitly use the demo as your base or pick its elements.

- skins with `cursormiddle` use a continuous [cursor trail][cursor-trail]. other skins use separate trail images.
- [followpoints][followpoints] leave a slider at its final endpoint, including repeats. their [animation][animation] loops once per second unless the skin specifies a frame rate.
- autoplay shows 100.00% accuracy. oversized percent textures shift the digits without drawing a visible symbol. the exported texture stays intact.
- the key counter simulates alternating keyboard presses. it uses the skin’s `scoreentry` digits first. the supplied aller font is used for game interface text, including key labels and the song selection preview. it leaves skin digits and the font picker alone. when available, local osu!stable resources can supply missing counter digits. builds without the supplied font can use local game labels, installed aller or lato.
- combo numbers appear only when the skin defines a combo prefix and supplies the digits.
- preview hides solid dark score panels it recognizes in full-width health bar backgrounds. the exported image keeps the original panel.
- scores, judgments and spinner motion are approximate.

</details>

## license

mixxer’s original source code is available under the [mit license](LICENSE). third-party code, fonts, images and sounds retain their own licenses. see the [credits](#credits) and [license notices](public/licenses).

## credits

mixxer’s approach to swapping files and categories was inspired by [osuskinmixer](https://github.com/rednir/osuskinmixer). the gameplay preview uses [osucad](https://github.com/minetoblend/osucad) as a reference for note stacking and follow points. mixxer includes [osucad’s mit notices](public/licenses/osucad.txt) for marvin schürz and ppy pty ltd.

the digit editor and settings panel take cues from the [osu! hitcircle generator](https://corne2plum3.github.io/osu-hitcircle-generator.github.io/) and [osuck’s skin.ini editor](https://skins.osuck.net/tools/skin.ini). the tools in **extras** draw on [optimized-hd2sd](https://github.com/breadles5/optimized-hd2sd) and [pingo](https://css-ig.net/pingo).

mixxer’s editor, violet hour and sea glass are original. the default score, hitsounds and optional osu! default demo come from the supplied osu!legacy skin, originally from [osu! resources](https://github.com/ppy/osu-resources). the [silver ss badge](public/licenses/osu-wiki.txt) is credited to the osu! wiki contributors under [cc by-nc 4.0](https://creativecommons.org/licenses/by-nc/4.0/). ibm plex mono and [lato](public/licenses/lato.txt) come from fontsource. the app bundles soundtouch for audio processing. check third-party licenses before distributing a build.

### skinning references

the [results screen](https://osu.ppy.sh/wiki/en/client/interface#results-screen) follows the supplied 2016 stable client's layout and the [ranking screen notes](https://osu.ppy.sh/wiki/en/skinning/interface#ranking-screen). fallback images in `src/assets/results` come from the supplied osu!ui and osu!gameplay resources.

the song select preview uses the [osu!stable interface reference](https://osu.ppy.sh/wiki/en/client/interface#song-select) and [skin layout notes](https://osu.ppy.sh/wiki/en/skinning/interface). the [community stable remake](https://github.com/amarillonl/osu-stable-remake) provided a second reference for control positions and spacing. the supplied 2016 client files informed the carousel, star scaling and legacy layout rules. the menu textures in `src/assets/song-select` come from the supplied osu!ui and osu!gameplay resources. local builds can also load `aller_bd.ttf` and `aller_lt.ttf` alongside the regular aller font for the menu.

- the osu! wiki on [skin.ini](https://osu.ppy.sh/wiki/en/skinning/skin.ini) and [font overlap](https://osu.ppy.sh/wiki/en/skinning/skin.ini#%5bfonts%5d)
- skinship’s [insta-fade guide](https://skinship.xyz/guides/insta_fade_hc) and [triple stacking tutorial](https://skinship.redo.ac/tutorial/standard#triple-stacking)
- community discussions on [stacking](https://www.reddit.com/r/osuskins/comments/1ctxpc4/) and [digit overlap](https://osu.ppy.sh/community/forums/topics/2106542)
- the osu! [legacy slider renderer][slider-body] and [legacy circle renderer][circle-renderer]

[cursor-trail]: https://github.com/ppy/osu/blob/master/osu.%47ame.%52ulesets.%4fsu/%53kinning/%4cegacy/%4cegacy%43ursor%54rail.cs
[followpoints]: https://github.com/ppy/osu/blob/master/osu.%47ame.%52ulesets.%4fsu/%4fbjects/%44rawables/%43onnections/%46ollow%50oint%43onnection.cs
[animation]: https://github.com/ppy/osu/blob/master/osu.%47ame/%53kinning/%4cegacy%53kin%45xtensions.cs
[slider-body]: https://github.com/ppy/osu/blob/master/osu.%47ame.%52ulesets.%4fsu/%53kinning/%4cegacy/%4cegacy%53lider%42ody.cs
[circle-renderer]: https://github.com/ppy/osu/blob/master/osu.%47ame.%52ulesets.%4fsu/%53kinning/%4cegacy/%4cegacy%4dain%43ircle%50iece.cs

[asset-list]: https://docs.google.com/spreadsheets/d/1bhn%56-%43%51%52%4dy3%5a0np%51d9%58%53o%54dk%59xz0ew5e648%5300qk%4a%5a8/edit?gid=2074725196
