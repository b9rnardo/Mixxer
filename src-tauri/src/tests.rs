use super::*;
use std::{
    fs,
    io::{Cursor, Write},
};
use tempfile::tempdir;

fn plan(mode: &str) -> Plan {
    Plan {
        base: 0,
        defaults: None,
        excluded: vec![],
        extras: Default::default(),
        ini: Default::default(),
        edits: BTreeMap::new(),
        recipe: circles::Recipe {
            mode: mode.into(),
            dots: false,
            combo: "#8040ff".into(),
        },
    }
}
#[test]
fn folder_to_osk_mix_and_reimport() -> Result<()> {
    let dir = tempdir()?;
    let folder = dir.path().join("base");
    fs::create_dir(&folder)?;
    let original = demo::generate(false)?;
    for (k, v) in &original.files {
        fs::write(folder.join(k), v.as_slice())?
    }
    fs::write(folder.join("extra.txt"), "keep")?;
    let archive = dir.path().join("other.osk");
    skin::save(&demo::generate(true)?.files, &archive)?;
    let before = fs::read(&archive)?;
    let lib = vec![
        Arc::new(skin::load(&folder)?),
        Arc::new(skin::load(&archive)?),
    ];
    let mut p = plan("original");
    p.edits.insert(
        "image/cursor".into(),
        Edit {
            source: Some(1),
            target: Some("#ff0000".into()),
            ..Default::default()
        },
    );
    p.edits.insert(
        "sound/normal-hitnormal".into(),
        Edit {
            source: Some(1),
            pitch: Some(4),
            speed: Some(125),
            ..Default::default()
        },
    );
    let dest = dir.path().join("mix.osk");
    p.export(&lib, "My mix", &dest)?;
    let exported = skin::load(&dest)?;
    assert_eq!(exported.name, "My mix");
    for path in ["cursor.png", "cursor@2x.png"] {
        let pixel = pixels::read(&exported.files[path])?.get_pixel(16, 16).0;
        assert_eq!(pixel, [246, 131, 131, 255]);
        assert_eq!(p.item(&lib, "image/cursor")?[path], exported.files[path]);
        assert_ne!(exported.files[path], lib[0].files[path]);
    }
    let sound = "normal-hitnormal.wav";
    assert_eq!(
        exported.files[sound],
        p.item(&lib, "sound/normal-hitnormal")?[sound]
    );
    assert_ne!(exported.files[sound], lib[1].files[sound]);
    assert_eq!(exported.files["extra.txt"].as_slice(), b"keep");
    assert!(p.export(&lib, "overwrite", &archive).is_err());
    assert_eq!(before, fs::read(&archive)?);
    for (k, v) in original.files {
        assert_eq!(&fs::read(folder.join(k))?, v.as_ref())
    }
    Ok(())
}
#[test]
fn conversions_respect_prefix_hd_overlap_combo_and_sliders() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    let config = skin::ini(&files)
        .replace("default", "Num\\Circle")
        .replace("[Colours]", "[Colours]\nCombo2: 100,200,100");
    files.insert("skin.ini".into(), config.into_bytes().into());
    for i in 0..10 {
        let v = files.remove(&format!("default-{i}.png")).unwrap();
        files.insert(format!("num/circle-{i}.png"), v);
    }
    let lib = vec![Arc::new(Skin::new(files, "base")?)];
    for mode in ["insta-fade", "triple stack"] {
        let mut p = plan(mode);
        p.recipe.dots = mode == "triple stack";
        let dir = tempdir()?;
        let dest = dir.path().join("output.osk");
        p.export(&lib, "circles", &dest)?;
        let out = skin::load(&dest)?;
        let config = skin::ini(&out.files);
        assert_eq!(skin::value(&config, "Combo1").unwrap(), "128,64,255");
        assert!(!config.contains("Combo2"));
        assert_eq!(skin::value(&config, "HitCircleOverlap").unwrap(), "150");
        for (suffix, d) in [(".png", 150), ("@2x.png", 300)] {
            for stem in [
                "hitcircle",
                "hitcircleoverlay",
                "sliderstartcircle",
                "sliderstartcircleoverlay",
                "num/circle-0",
                "num/circle-1",
            ] {
                let img = pixels::read(&out.files[&format!("{stem}{suffix}")])?;
                let visible = img.pixels().any(|v| v[3] > 0);
                if stem.starts_with("num") {
                    assert_eq!(img.dimensions(), (d, d));
                    assert_eq!(visible, stem.ends_with('1'))
                } else {
                    assert_eq!(visible, mode == "triple stack")
                }
            }
        }
        let proof = circles::proof(&p.assemble(&lib, true)?, &out.prefix, &p.recipe)?;
        assert_eq!(proof.circles.len(), 3);
        assert_eq!(proof.sliders.len(), 3);
        assert_eq!(
            proof.circles,
            circles::proof(&out.files, &out.prefix, &p.recipe)?.circles
        );
    }
    Ok(())
}
#[test]
fn independent_pitch_and_tempo_and_short_clips() -> Result<()> {
    let sine: Vec<_> = (0..44100)
        .map(|n| (std::f32::consts::TAU * 440. * n as f32 / 44100.).sin() * 0.5)
        .collect();
    let bytes = audio::wav(&sine, 44100, 1)?;
    for (pitch, speed, expected) in [(12, 100, 880.), (0, 150, 440.), (-12, 75, 220.)] {
        let rendered = audio::render(&bytes, pitch, speed)?;
        let samples: Vec<_> = hound::WavReader::new(Cursor::new(rendered))?
            .samples::<i16>()
            .collect::<Result<_, _>>()?;
        let hz = samples.windows(2).filter(|x| x[0] < 0 && x[1] >= 0).count() as f64 * 44100.
            / samples.len() as f64;
        assert!((hz - expected).abs() < 15., "{hz}");
        assert!(samples.len().abs_diff(4410000 / speed as usize) < 150);
    }
    let short = audio::render(&audio::wav(&sine[..1200], 44100, 1)?, 4, 125)?;
    assert!(short.len() > 1000);
    Ok(())
}
#[test]
fn refuses_traversal_and_keeps_archive_in_memory() -> Result<()> {
    let dir = tempdir()?;
    let path = dir.path().join("bad.osk");
    let mut z = zip::ZipWriter::new(fs::File::create(&path)?);
    z.start_file("../outside.png", zip::write::SimpleFileOptions::default())?;
    z.write_all(b"bad")?;
    z.finish()?;
    assert!(skin::load(&path).is_err());
    Ok(())
}

#[test]
fn sd_and_hd_only_sources_use_the_same_logical_size() -> Result<()> {
    for hd in [false, true] {
        let mut files = demo::generate(false)?.files;
        files.retain(|p, _| !p.ends_with(".png") || p.ends_with("@2x.png") == hd);
        let mut recipe = plan("insta-fade").recipe;
        recipe.dots = true;
        circles::convert(&mut files, "default", &recipe)?;
        assert_eq!(
            skin::value(&skin::ini(&files), "HitCircleOverlap").unwrap(),
            "150"
        );
        assert_eq!(pixels::read(&files["default-9.png"])?.width(), 150);
        assert_eq!(files.contains_key("default-9@2x.png"), hd);
        if hd {
            assert_eq!(pixels::read(&files["default-9@2x.png"])?.width(), 300);
        }
        let proof = circles::proof(&files, "default", &recipe)?;
        assert_ne!(proof.circles, proof.sliders);
        assert_eq!(proof.sliders[0], proof.sliders[1]);
        assert_eq!(proof.circles[0], proof.circles[1]);
    }
    Ok(())
}

#[test]
fn defaults_swap_between_prefixes_keeps_base_paths() -> Result<()> {
    let donor = demo::generate(true)?;
    let mut files = demo::generate(false)?.files;
    let config = skin::ini(&files).replace("default", "Numbers\\Custom");
    files.insert("skin.ini".into(), config.into_bytes().into());
    for i in 0..10 {
        files.remove(&format!("default-{i}.png"));
        files.insert(
            format!("numbers/custom-{i}.png"),
            files["cursor.png"].clone(),
        );
    }
    let base = Skin::new(files, "custom")?;
    assert_eq!(base.summary(0).prefix, "numbers/custom");
    let lib = vec![Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    for i in 0..10 {
        mix.edits.insert(
            format!("digit/{i}"),
            Edit {
                source: Some(1),
                ..Default::default()
            },
        );
    }
    let dir = tempdir()?;
    let dest = dir.path().join("defaults.osk");
    mix.export(&lib, "defaults swap", &dest)?;
    let out = skin::load(&dest)?;
    for i in 0..10 {
        assert_eq!(
            out.files[&format!("numbers/custom-{i}.png")],
            lib[1].files[&format!("default-{i}.png")]
        );
        assert!(!out.files.contains_key(&format!("default-{i}.png")));
    }
    assert_eq!(
        out.files["hitcircleoverlay.png"],
        lib[0].files["hitcircleoverlay.png"]
    );
    Ok(())
}

#[test]
fn target_hue_rotates_all_colours_and_keeps_neutrals_and_alpha() {
    let samples = [
        ([255, 0, 0, 255], [0, 0, 255, 255]),
        ([64, 0, 0, 255], [0, 0, 64, 255]),
        ([255, 170, 170, 170], [170, 170, 255, 170]),
        ([0, 255, 0, 88], [255, 0, 0, 88]),
        ([0, 0, 255, 55], [0, 255, 0, 55]),
        ([128, 128, 128, 77], [128, 128, 128, 77]),
        ([255, 255, 255, 255], [255, 255, 255, 255]),
        ([0, 0, 0, 255], [0, 0, 0, 255]),
        ([64, 32, 0, 0], [64, 32, 0, 0]),
    ];
    let src = image::RgbaImage::from_fn(samples.len() as u32, 1, |x, _| {
        image::Rgba(samples[x as usize].0)
    });
    let base = recolor::dominant(&src);
    assert_eq!(base, Some([255, 0, 0]));
    for target in [[0, 0, 255], [40, 40, 120], [210, 210, 255]] {
        let mut img = src.clone();
        recolor::Adjustment::new(base, Some(target), 0, 0).apply(&mut img);
        for (pixel, (_, expected)) in img.pixels().zip(samples) {
            assert_eq!(pixel.0, expected);
        }
    }
}

#[test]
fn hue_shift_preserves_min_max_and_is_reversible() {
    let src = image::RgbaImage::from_fn(256, 256, |x, y| {
        image::Rgba([
            x as u8,
            y as u8,
            ((x * 7 + y * 19) % 256) as u8,
            ((x + y) % 256) as u8,
        ])
    });
    let mut img = src.clone();
    let from = Some([212, 42, 197]);
    let to = Some([45, 220, 200]);
    recolor::Adjustment::new(from, to, 0, 0).apply(&mut img);
    for (p, q) in src.pixels().zip(img.pixels()) {
        assert_eq!(p[3], q[3]);
        assert_eq!(p.0[..3].iter().min(), q.0[..3].iter().min());
        assert_eq!(p.0[..3].iter().max(), q.0[..3].iter().max());
    }
    recolor::Adjustment::new(to, from, 0, 0).apply(&mut img);
    assert!(img
        .as_raw()
        .iter()
        .zip(src.as_raw())
        .all(|(a, b)| a.abs_diff(*b) <= 1));
}

#[test]
fn hue_reference_handles_the_red_seam_and_hd_sd_share_the_rotation() -> Result<()> {
    let hd = image::RgbaImage::from_fn(7, 1, |x, _| {
        image::Rgba(match x {
            0 | 1 => [255, 0, 4, 255],
            2 | 3 => [255, 4, 0, 255],
            _ => [0, 255, 0, 255],
        })
    });
    let reference = recolor::dominant(&hd).unwrap();
    assert_eq!(reference[0], 255);
    let sd = image::RgbaImage::from_pixel(1, 1, image::Rgba([0, 255, 0, 255]));
    let mut files = Files::new();
    for (name, img) in [("cursor.png", sd), ("cursor@2x.png", hd)] {
        files.insert(name.into(), pixels::encode(&img, false)?.into());
    }
    let lib = vec![Arc::new(Skin::new(files, "dual")?)];
    let mut p = plan("original");
    p.edits.insert(
        "image/cursor".into(),
        Edit {
            target: Some("#0000ff".into()),
            ..Default::default()
        },
    );
    let item = p.item(&lib, "image/cursor")?;
    let hd = pixels::read(&item["cursor@2x.png"])?;
    let sd = pixels::read(&item["cursor.png"])?;
    assert_eq!(hd.get_pixel(6, 0), sd.get_pixel(0, 0));
    assert_eq!(sd.get_pixel(0, 0)[0], 255);
    Ok(())
}

#[test]
fn sliders_render_custom_endpoints_track_and_edited_tail() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    let config = skin::update(
        &skin::ini(&files),
        "[Colours]",
        &[
            ("SliderBorder", "17,33,55".into()),
            ("SliderTrackOverride", "0, 0, 0".into()),
        ],
    );
    files.insert("skin.ini".into(), config.into_bytes().into());
    for (name, color) in [
        ("sliderstartcircle", [0, 255, 0, 255]),
        ("sliderendcircle", [255, 0, 0, 255]),
    ] {
        let img = image::RgbaImage::from_pixel(40, 40, image::Rgba(color));
        files.insert(format!("{name}.png"), pixels::encode(&img, false)?.into());
    }
    let lib = vec![Arc::new(Skin::new(files, "custom")?)];
    let mut p = plan("original");
    p.recipe.combo = "#ffffff".into();
    p.edits.insert(
        "image/sliderendcircle".into(),
        Edit {
            target: Some("#0000ff".into()),
            ..Default::default()
        },
    );
    let proof = circles::proof(&p.assemble(&lib, true)?, "default", &p.recipe)?;
    let raw = STANDARD.decode(proof.sliders[0].split_once(',').unwrap().1)?;
    let im = pixels::read(&raw)?;
    assert_eq!(im.dimensions(), (640, 320));
    assert_eq!(im.get_pixel(480, 160).0, [0, 0, 255, 255]);
    // Sample the head outside the anti-aliased digit.
    assert_eq!(im.get_pixel(187, 160).0, [0, 255, 0, 255]);
    assert_eq!(im.get_pixel(320, 50).0, [17, 33, 55, 255]);
    assert_eq!(im.get_pixel(320, 160).0, [63, 63, 63, 179]);
    assert!(im.get_pixel(320, 160)[0] > im.get_pixel(320, 60)[0]);
    assert_eq!(im.get_pixel(320, 30)[3], 0);
    assert_eq!(im.get_pixel(480, 46).0, [17, 33, 55, 255]);
    let exported = circles::proof(&p.assemble(&lib, false)?, "default", &p.recipe)?;
    assert_eq!(proof.sliders, exported.sliders);
    Ok(())
}

#[test]
fn demo_slider_uses_combo_and_default_border() -> Result<()> {
    let demo = demo::generate(false)?;
    let mut recipe = plan("original").recipe;
    recipe.combo = demo.summary(0).combo;
    let proof = circles::proof(&demo.files, &demo.prefix, &recipe)?;
    let image = STANDARD.decode(proof.sliders[0].split_once(',').unwrap().1)?;
    let slider = pixels::read(&image)?;
    let middle = slider.get_pixel(320, 160);
    assert!(middle[2] > middle[0] && middle[0] > middle[1]);
    assert_eq!(slider.get_pixel(320, 50).0, [255; 4]);
    let mut canvas = image::RgbaImage::from_pixel(640, 320, image::Rgba([17, 17, 20, 255]));
    image::imageops::overlay(&mut canvas, &slider, 0, 0);
    if let Some(destination) = std::env::var_os("MIXXER_PROOF_DIR") {
        fs::create_dir_all(&destination)?;
        canvas.save(Path::new(&destination).join("demo-slider.png"))?;
    }
    Ok(())
}

#[test]
fn generated_digits_and_effects_survive_export() -> Result<()> {
    let fonts = defaults::fonts();
    let face = fonts
        .iter()
        .find(|f| {
            matches!(
                f.name.as_str(),
                "Arial-BoldMT" | "Arial-Bold" | "DejaVuSans-Bold" | "LiberationSans-Bold"
            )
        })
        .or_else(|| fonts.iter().find(|f| f.name.contains("Sans")))
        .context("Install a sans-serif font to run the font test.")?;
    let mut plan = plan("original");
    plan.defaults = Some(defaults::Settings {
        font: face.id.clone(),
        size: 42,
        gap: 3,
        fill: "#ff0080".into(),
        gradient: Some(defaults::Gradient {
            color: "#80ffff".into(),
            angle: 90,
            scale: 100,
        }),
        shadow: Some(defaults::Shadow {
            color: "#000000".into(),
            opacity: 70,
            angle: 120,
            distance: 3,
            spread: 25,
            blur: 4,
        }),
    });
    let lib = vec![Arc::new(demo::generate(false)?)];
    let dir = tempdir()?;
    let blank = vec![Arc::new(Skin::blank()?)];
    let digits_only = plan.output(&blank, "digits")?;
    assert_eq!(digits_only.len(), 21);
    assert!(digits_only.contains_key("default-9@2x.png"));
    assert!(!digits_only.contains_key("hitcircle.png"));
    let path = dir.path().join("generated.osk");
    plan.export(&lib, "generated", &path)?;
    let out = skin::load(&path)?;
    let config = skin::ini(&out.files);
    let overlap = skin::value(&config, "HitCircleOverlap")
        .unwrap()
        .parse::<i32>()?;
    assert_eq!(overlap, 23);
    for i in 0..10 {
        let sd = pixels::read(&out.files[&format!("default-{i}.png")])?;
        let hd = pixels::read(&out.files[&format!("default-{i}@2x.png")])?;
        assert_eq!(hd.dimensions(), (sd.width() * 2, sd.height() * 2));
        assert_eq!(sd.height(), 42 + 2 * 13);
        assert!(hd.pixels().any(|p| p[0] == 0 && p[3] > 10));
        assert!(hd.pixels().any(|p| p[1] > 190 && p[3] == 255));
        assert!(hd.pixels().any(|p| p[1] < 60 && p[3] == 255));
        assert!(hd
            .rows()
            .all(|mut r| r.next().unwrap()[3] == 0 && r.next_back().unwrap()[3] == 0));
    }
    let proof = circles::proof(&out.files, &out.prefix, &plan.recipe)?;
    if let Some(destination) = std::env::var_os("MIXXER_PROOF_DIR") {
        fs::create_dir_all(&destination)?;
        let mut sheet = image::RgbaImage::from_pixel(960, 320, image::Rgba([17, 17, 20, 255]));
        for (i, img) in proof.circles.iter().enumerate() {
            let tile = pixels::read(&STANDARD.decode(img.split_once(',').unwrap().1)?)?;
            image::imageops::overlay(&mut sheet, &tile, i as i64 * 320 - 160, 0);
        }
        sheet.save(Path::new(&destination).join("generated-defaults.png"))?;
    }
    plan.recipe.mode = "insta-fade".into();
    let converted = plan.assemble(&lib, false)?;
    assert_eq!(
        skin::value(&skin::ini(&converted), "HitCircleOverlap").unwrap(),
        "150"
    );
    Ok(())
}

#[test]
fn cleanup_protects_references_and_writes_only_new_copies() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    let config = skin::ini(&files) + "[Mania]\nNoteImage0: mania\\tap\n";
    files.insert("skin.ini".into(), config.into_bytes().into());
    for file in [
        "source.psd",
        "extras/a.png",
        "mania/tap-0@2x.png",
        "credits.txt",
        "other.zip",
    ] {
        files.insert(file.into(), vec![1].into());
    }
    let extras = cleanup::candidates(&files, &Default::default());
    assert_eq!(extras.len(), 3);
    let lib = vec![Arc::new(Skin::new(files, "base")?)];
    let mut p = plan("original");
    p.excluded = extras
        .into_iter()
        .filter(|x| !x.review)
        .map(|x| x.path)
        .collect();
    let dir = tempdir()?;
    let path = dir.path().join("new skin");
    let output = p.output(&lib, "clean")?;
    cleanup::save_folder(&output, &path)?;
    assert!(!path.join("source.psd").exists());
    assert!(path.join("extras/a.png").exists());
    assert!(lib[0].files.contains_key("source.psd"));
    assert!(cleanup::save_folder(&output, &path).is_err());
    p.excluded.push("hitcircle.png".into());
    assert!(p.output(&lib, "protected").is_err());
    Ok(())
}

#[test]
fn external_font_and_shared_prefix_do_not_replace_score_digits() -> Result<()> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let file = db
        .faces()
        .find_map(|face| match &face.source {
            fontdb::Source::File(path)
                if ["ArialMT", "Arial-BoldMT", "DejaVuSans", "LiberationSans"]
                    .contains(&face.post_script_name.as_str()) =>
            {
                Some(path.clone())
            }
            _ => None,
        })
        .context("A local TrueType test font is required.")?;
    let dir = tempdir()?;
    let copy = dir.path().join("temporary.ttf");
    fs::copy(file, &copy)?;
    let font = defaults::add_font(&copy)?.remove(0);
    assert!(font.external);
    fs::remove_file(copy)?;
    let mut files = demo::generate(false)?.files;
    let ini = skin::update(
        &skin::ini(&files),
        "[Fonts]",
        &[("ScorePrefix", "default".into())],
    );
    files.insert("skin.ini".into(), ini.into_bytes().into());
    let base = Arc::new(Skin::new(files, "test")?);
    let mut p = plan("original");
    p.defaults = Some(defaults::Settings {
        font: font.id,
        size: 54,
        gap: 7,
        fill: "#ffffff".into(),
        gradient: None,
        shadow: None,
    });
    let output = p.output(std::slice::from_ref(&base), "font test")?;
    assert_eq!(base.files["default-1.png"], output["default-1.png"]);
    let config = skin::ini(&output);
    let prefix = skin::value(&config, "HitCirclePrefix").unwrap();
    assert_ne!(prefix, "default");
    assert!(output.contains_key(&format!("{prefix}-9@2x.png")));
    assert!(!output.keys().any(|k| k.ends_with(".ttf")));
    assert_eq!(skin::value(&config, "HitCircleOverlap").unwrap(), "-3");
    Ok(())
}

#[test]
fn hit_cut_exports_only_the_requested_sequence_per_resolution() -> Result<()> {
    use image::{Rgba, RgbaImage};
    let mut files = Files::new();
    for (i, path) in [
        "hit50.png",
        "hit50-0.png",
        "hit50@2x.png",
        "hit100-0@2x.png",
        "hit100k.png",
        "hit50-1.png",
        "hit50-14.png",
        "hit100-25@2x.png",
        "hit50-old.png",
        "hit300-15.png",
        "other/hit50-17.png",
    ]
    .iter()
    .enumerate()
    {
        let img = RgbaImage::from_pixel(4, 4, Rgba([i as u8, 0, 0, 255]));
        files.insert(path.to_string(), pixels::encode(&img, false)?.into());
    }
    let lib = vec![Arc::new(Skin::new(files.clone(), "hits")?)];
    let mut p = plan("original");
    let mut unchanged = files.clone();
    assert_eq!(p.extras.apply(&mut unchanged, &[])?.trimmed, 0);
    assert_eq!(unchanged, files);

    let dir = tempdir()?;
    for last in [8, 12] {
        p.extras = serde_json::from_value(serde_json::json!({
            "sd": "off", "hitCut": last.to_string(), "optimize": false
        }))?;
        let (output, report) = p.prepare(&lib, "cut")?;
        assert_eq!(report.trimmed, 3);
        let dest = dir.path().join(format!("cut-{last}.osk"));
        p.export(&lib, "cut", &dest)?;
        let out = skin::load(&dest)?.files;
        assert_eq!(out, output);
        for (name, scale, source) in [
            ("hit50", "", "hit50-0.png"),
            ("hit50", "@2x", "hit50@2x.png"),
            ("hit100", "@2x", "hit100-0@2x.png"),
            ("hit100k", "", "hit100k.png"),
        ] {
            for n in 0..=last {
                assert_eq!(out[&format!("{name}-{n}{scale}.png")], files[source]);
            }
            let blank = pixels::read(&out[&format!("{name}-{}{scale}.png", last + 1)])?;
            assert_eq!(blank, RgbaImage::new(1, 1));
        }
        for path in [
            "hit50-14.png",
            "hit100-25@2x.png",
            "hit100-0.png",
            "hit100k-0@2x.png",
        ] {
            assert!(!out.contains_key(path));
        }
        for path in [
            "hit50.png",
            "hit50-old.png",
            "hit300-15.png",
            "other/hit50-17.png",
        ] {
            assert_eq!(out[path], files[path]);
        }
    }
    assert_eq!(lib[0].files, files);
    Ok(())
}

#[test]
fn hit_cut_supports_partial_skins_and_sd_generation() -> Result<()> {
    use image::{Rgba, RgbaImage};
    let mut files = Files::new();
    let hd = RgbaImage::from_pixel(8, 8, Rgba([255, 0, 0, 255]));
    files.insert("hit100@2x.png".into(), pixels::encode(&hd, false)?.into());
    let options = optimize::Options {
        hit_cut: optimize::HitCut::After8,
        sd: optimize::Sd::Missing,
        optimize: true,
    };
    let report = options.apply(&mut files, &[])?;
    assert_eq!(report.trimmed, 1);
    assert_eq!(pixels::read(&files["hit100-8@2x.png"])?, hd);
    assert_eq!(pixels::read(&files["hit100-8.png"])?.dimensions(), (4, 4));
    assert_eq!(pixels::read(&files["hit100-9.png"])?, RgbaImage::new(1, 1));
    assert!(files.keys().all(|name| name.starts_with("hit100")));
    Ok(())
}

#[test]
fn extras_preserve_hd_handle_alpha_and_reduce_png_in_export() -> Result<()> {
    use image::{Rgba, RgbaImage};
    let mut files = Files::new();
    let hd = RgbaImage::from_fn(64, 48, |x, _| {
        if x < 31 {
            Rgba([255, 0, 0, 255])
        } else {
            Rgba([0, 255, 0, 0])
        }
    });
    let original = pixels::encode(&hd, false)?;
    for stem in ["nested/test", "cursor", "other", "spare"] {
        files.insert(format!("{stem}@2x.png"), original.clone().into());
    }
    files.insert("broken.png".into(), vec![1, 2].into());
    files.insert(
        "cursor.png".into(),
        pixels::encode(&RgbaImage::new(1, 1), false)?.into(),
    );
    let lib = vec![Arc::new(Skin::new(files, "hd test")?)];
    let mut p = plan("original");
    p.extras.sd = optimize::Sd::Missing;
    let mut working = lib[0].files.clone();
    let report = p.extras.apply(&mut working, &["spare.png".into()])?;
    assert_eq!(report.generated, 2);
    assert!(!working.contains_key("spare.png"));
    assert_eq!(working["cursor.png"], lib[0].files["cursor.png"]);
    assert_eq!(working["nested/test@2x.png"].as_slice(), original);
    let sd = pixels::read(&working["nested/test.png"])?;
    assert_eq!(sd.dimensions(), (32, 24));
    assert!(sd.pixels().all(|p| p[1] == 0));
    assert!(sd.pixels().any(|p| p[3] > 0 && p[3] < 255 && p[0] == 255));
    p.extras.optimize = true;
    p.extras.sd = optimize::Sd::Replace;
    let report = p.extras.apply(&mut working, &[])?;
    assert!(report.saved > 0);
    assert_eq!(report.skipped, 1);
    let dir = tempdir()?;
    let dest = dir.path().join("optimized.osk");
    p.export(&lib, "optimized", &dest)?;
    let out = skin::load(&dest)?;
    assert_eq!(pixels::read(&out.files["cursor.png"])?, sd);
    assert_eq!(pixels::read(&out.files["nested/test@2x.png"])?, hd);
    assert_eq!(out.files["broken.png"].as_slice(), [1, 2]);
    assert!(!lib[0].files.contains_key("nested/test.png"));
    Ok(())
}

#[test]
fn ini_merge_and_viewer_match_reopened_archive() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    let previous = skin::ini(&files)
        + "// preserve\n[Mania]\nKeys: 4\n[Mania]\nKeys: 7\n[Unknown]\nCursorRotate: 5\n";
    files.insert("skin.ini".into(), previous.clone().into_bytes().into());
    let lib = vec![Arc::new(Skin::new(files, "test")?)];
    assert!(!lib[0].summary(0).config.contains_key("CursorRotate"));
    let mut p = plan("original");
    for (key, value) in [
        ("Combo1", "#00faff"),
        ("Combo2", "#ef1055"),
        ("SliderBorder", "#402058"),
        ("Author", "Test Name"),
        ("CursorRotate", "0"),
        ("HitCircleOverlap", "-7"),
        ("Version", ""),
    ] {
        p.ini.insert(key.into(), value.into());
    }
    p.edits.insert(
        "image/cursor".into(),
        Edit {
            target: Some("#ff0000".into()),
            ..Default::default()
        },
    );
    let mixed = p.assemble(&lib, false)?;
    let scene = viewer::scene(&mixed, "default")?;
    assert_eq!(scene.config["Combo1"], "#00faff");
    assert_eq!(scene.config["Combo2"], "#ef1055");
    assert_eq!(scene.config["HitCircleOverlap"], "-7");
    assert_eq!(scene.sprites["digit-9"].url, uri(&mixed["default-9.png"]));
    let dir = tempdir()?;
    let dest = dir.path().join("test.osk");
    p.export(&lib, "new", &dest)?;
    let out = skin::load(&dest)?;
    let text = skin::ini(&out.files);
    assert!(text.contains("// preserve\r\n[Mania]\r\nKeys: 4\r\n[Mania]\r\nKeys: 7"));
    assert!(text.contains("[Unknown]\r\nCursorRotate: 5"));
    let settings = out.summary(0).config;
    assert_eq!(settings["Combo2"], "#ef1055");
    assert_eq!(settings["CursorRotate"], "0");
    assert_eq!(settings["Author"], "Test Name");
    assert!(!settings.contains_key("Version"));
    assert_eq!(out.combo, [0, 250, 255]);
    assert_eq!(skin::ini(&lib[0].files), previous);
    let reopened = viewer::scene(&out.files, &out.prefix)?;
    assert_eq!(scene.config, reopened.config);
    for (key, sprite) in &scene.sprites {
        assert_eq!(reopened.sprites[key].url, sprite.url);
    }
    assert_eq!(
        circles::proof(&mixed, "default", &p.recipe)?.sliders,
        circles::proof(&out.files, &out.prefix, &p.recipe)?.sliders
    );
    assert_eq!(
        scene.sprites["cursor"].url,
        uri(&out.files["cursor@2x.png"])
    );
    p.ini.insert("Author".into(), "a\n[General]".into());
    assert!(p.output(&lib, "bad").is_err());
    Ok(())
}

#[test]
fn grayscale_stays_neutral_and_adjustments_are_independent() {
    let mut gray =
        image::RgbaImage::from_fn(256, 1, |x, _| image::Rgba([x as u8, x as u8, x as u8, 123]));
    let original = gray.clone();
    let source = recolor::dominant(&gray);
    assert_eq!(source, None);
    let adjust = recolor::Adjustment::new(source, Some([255, 0, 0]), 0, 0);
    assert!(!adjust.active());
    adjust.apply(&mut gray);
    assert_eq!(gray, original);
    let sample = image::RgbaImage::from_pixel(1, 1, image::Rgba([150, 100, 50, 123]));
    for (s, l, expected) in [
        (100, 0, [200, 100, 0, 123]),
        (-100, 0, [100, 100, 100, 123]),
        (0, -50, [75, 50, 25, 123]),
        (0, 100, [255, 255, 255, 123]),
    ] {
        let mut img = sample.clone();
        recolor::Adjustment::new(None, None, s, l).apply(&mut img);
        assert_eq!(img.get_pixel(0, 0).0, expected);
    }
}

#[test]
fn chart_import_uses_timing_curves_repeats_and_samples() -> Result<()> {
    let fixture = include_str!("../fixtures/timing.osu");
    let demo = chart::parse(fixture.as_bytes())?;
    assert_eq!(demo.notes[10].number, 11);
    let bend = &demo.notes[1];
    assert!(bend.path.len() > 70);
    assert!((bend.end - 1887.5).abs() < 0.01);
    assert!(bend.path[bend.path.len() / 2][1] < 100.);
    assert!(bend.sounds[0].iter().any(|s| s == "normal-hitwhistle"));
    assert_eq!(demo.notes[4].spans, 2);
    assert!(demo.notes.last().unwrap().spin);
    let test = fixture
        .replace("0,400,4", "0,200,4")
        .replace("CircleSize:4", "CircleSize:6");
    let chart = chart::parse(test.as_bytes())?;
    assert_eq!(chart.cs, 6.);
    assert!((chart.notes[1].end - 1543.75).abs() < 0.01);
    assert!(chart::parse(test.replace("Mode: 0", "Mode: 3").as_bytes()).is_err());
    Ok(())
}

#[test]
fn bundled_difficulties_match_beatconnect_selection() -> Result<()> {
    use std::io::Read;
    let list: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../src/preview-maps.json"))?;
    let mut archive = zip::ZipArchive::new(Cursor::new(chart::ARCHIVE))?;
    assert_eq!(list.len(), 15);
    assert_eq!(archive.len(), list.len());
    let mut sets = std::collections::HashSet::new();
    for item in list {
        let id = item["id"].as_u64().unwrap() as u32;
        assert!(item["stars"].as_f64().unwrap() > 6.7);
        let mut bytes = Vec::new();
        archive
            .by_name(&format!("{id}.osu"))?
            .read_to_end(&mut bytes)?;
        let map = rosu_map::Beatmap::from_bytes(&bytes)?;
        assert_eq!(map.beatmap_id as u32, id);
        assert_eq!(map.beatmap_set_id, item["set"].as_i64().unwrap() as i32);
        assert!(sets.insert(map.beatmap_set_id));
        assert_eq!(map.version, item["diff"]);
        let chart = chart::read(id)?;
        let expected = match id {
            5840774 => Some(148756.),
            4111828 => Some(86323.),
            5024509 => Some(57977.),
            5736683 => Some(16484.),
            5127786 => Some(46422.),
            5964865 => Some(77078.),
            5891068 => Some(27926.),
            6043735 => Some(102235.),
            6005238 => Some(87075.),
            5991796 => Some(85090.),
            5411215 => Some(26880.),
            5922746 => Some(60817.),
            5464086 => Some(107317.),
            5565451 | 4680951 => None,
            _ => panic!("Unknown chart {id}"),
        };
        assert_eq!(chart.kiai, expected, "kiai for {id}");
        assert_eq!(chart.notes.len(), map.hit_objects.len());
        assert!(chart
            .notes
            .windows(2)
            .all(|pair| pair[0].start <= pair[1].start));
    }
    assert!(chart::read(0).is_err());
    Ok(())
}

#[test]
fn animated_skin_layers_and_demo_fixture() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    files.insert("sliderb0@2x.png".into(), files["cursor@2x.png"].clone());
    files.insert("sliderb1.png".into(), files["cursortrail.png"].clone());
    files.insert("followpoint-0.png".into(), files["cursor.png"].clone());
    let scene = viewer::scene(&files, "default")?;
    assert_eq!(scene.sprites["sliderb:0"].url, uri(&files["cursor@2x.png"]));
    assert_eq!(
        scene.sprites["sliderb:1"].url,
        uri(&files["cursortrail.png"])
    );
    assert!(scene.sprites.contains_key("followpoint:0"));
    let demo = demo::generate(false)?;
    let scene = viewer::scene(&demo.files, &demo.prefix)?;
    let fixture = serde_json::json!({"scene":scene,"chart":chart::read(5840774)?});
    assert_eq!(fixture["scene"]["sprites"]["cursor"]["width"], 32.);
    if let Some(dir) = std::env::var_os("MIXXER_PROOF_DIR") {
        fs::create_dir_all(&dir)?;
        for (name, bytes) in &demo.files {
            if name.ends_with(".wav") {
                fs::write(Path::new(&dir).join(name), bytes.as_slice())?;
            }
        }
        fs::write(
            Path::new(&dir).join("demo.json"),
            serde_json::to_vec(&fixture)?,
        )?;
    }
    Ok(())
}

#[test]
fn empty_media_do_not_block_archives_folders_or_batch_edits() -> Result<()> {
    let dir = tempdir()?;
    let mut files = Files::new();
    let empty = audio::wav(&[], 44100, 2)?;
    assert!(audio::render_clip(&empty, 2, 105)?.is_none());
    let silent = audio::wav(&[0.; 1200], 44100, 1)?;
    let transparent = pixels::encode(&image::RgbaImage::new(1, 1), false)?;
    files.insert("coins-earn.wav".into(), empty.clone().into());
    files.insert("silent.wav".into(), silent.clone().into());
    files.insert(
        "normal-hitnormal.wav".into(),
        audio::wav(&[0.25; 1200], 44100, 1)?.into(),
    );
    files.insert("followpoint.png".into(), transparent.clone().into());
    for path in [
        "normal-hitnormal.ogg",
        "placeholder.jpg",
        "bad@2x.png",
        "followpoint@2x.png",
        "missing.mp3",
        "keep.txt",
    ] {
        files.insert(path.into(), Vec::new().into());
    }
    let source = dir.path().join("original.osk");
    skin::save(&files, &source)?;
    let original = fs::read(&source)?;
    let lib = vec![Arc::new(skin::load(&source)?)];
    assert!(!lib[0]
        .summary(0)
        .items
        .iter()
        .any(|k| k == "sound/coins-earn"));
    let mut p = plan("original");
    p.extras.sd = optimize::Sd::Replace;
    p.extras.optimize = true;
    for key in [
        "sound/coins-earn",
        "sound/normal-hitnormal",
        "sound/missing",
    ] {
        p.edits.insert(
            key.into(),
            Edit {
                pitch: Some(1),
                ..Default::default()
            },
        );
    }
    for key in ["image/placeholder", "image/bad", "image/followpoint"] {
        p.edits.insert(
            key.into(),
            Edit {
                target: Some("#00ffff".into()),
                ..Default::default()
            },
        );
    }
    let out = p.output(&lib, "new")?;
    assert_eq!(out.len(), 5);
    assert_eq!(out["silent.wav"].as_slice(), silent);
    assert_eq!(pixels::read(&out["followpoint.png"])?.get_pixel(0, 0)[3], 0);
    assert_ne!(files["normal-hitnormal.wav"], out["normal-hitnormal.wav"]);
    assert!(out["keep.txt"].is_empty());
    let archive = dir.path().join("new.osk");
    let folder = dir.path().join("new");
    p.export(&lib, "new", &archive)?;
    cleanup::save_folder(&out, &folder)?;
    let zip = zip::ZipArchive::new(fs::File::open(archive)?)?;
    assert_eq!(zip.len(), out.len());
    for path in [
        "coins-earn.wav",
        "normal-hitnormal.ogg",
        "placeholder.jpg",
        "bad@2x.png",
        "followpoint@2x.png",
        "missing.mp3",
    ] {
        assert!(zip.index_for_name(path).is_none());
        assert!(!folder.join(path).exists());
    }
    assert_eq!(fs::read(&source)?, original);
    Ok(())
}

#[test]
fn omits_empty_sound_donors_but_reports_nonempty_decode_errors() -> Result<()> {
    let mut files = demo::generate(false)?.files;
    files.insert(
        "normal-hitnormal.wav".into(),
        audio::wav(&[], 44100, 1)?.into(),
    );
    files.insert("broken.wav".into(), b"malformed audio".to_vec().into());
    let lib = vec![
        Arc::new(demo::generate(false)?),
        Arc::new(Skin::new(files, "other")?),
    ];
    let mut p = plan("original");
    let edit = Edit {
        source: Some(1),
        pitch: Some(3),
        ..Default::default()
    };
    p.edits
        .insert("sound/normal-hitnormal".into(), edit.clone());
    assert!(!p.output(&lib, "mix")?.contains_key("normal-hitnormal.wav"));
    assert!(lib[0].files.contains_key("normal-hitnormal.wav"));
    p.edits.insert("sound/broken".into(), edit);
    assert!(p.output(&lib, "mix").is_err());
    Ok(())
}

#[test]
fn vorbis_headers_without_audio_are_empty() {
    fn page(payload: &[u8], position: u64) -> Vec<u8> {
        let mut p = vec![0; 28];
        p[..4].copy_from_slice(b"OggS");
        p[6..14].copy_from_slice(&position.to_le_bytes());
        p[26] = 1;
        p[27] = payload.len() as u8;
        p.extend_from_slice(payload);
        p
    }
    let mut ogg = [
        page(b"\x01vorbis", 0),
        page(b"\x03vorbis", 0),
        page(b"\x05vorbis", 0),
    ]
    .concat();
    assert!(audio::empty(&ogg));
    ogg.extend(page(&[0], 0));
    assert!(audio::empty(&ogg));
    ogg.extend(page(&[0], 1));
    assert!(!audio::empty(&ogg));
}

#[test]
fn gsm_wav_preserves_playback_rate_and_frame_count() -> Result<()> {
    let mut payload = Vec::new();
    let samples = (0..3200)
        .map(|i| ((i as f32 * 0.16).sin() * 12000.) as i16)
        .collect::<Vec<_>>();
    soundkit_gsm::GsmEncoder::new_microsoft()
        .encode_to_vec(&samples, &mut payload)
        .map_err(anyhow::Error::msg)?;
    let mut data = b"RIFF".to_vec();
    data.extend((52 + payload.len() as u32).to_le_bytes());
    data.extend(b"WAVEfmt ");
    data.extend(20u32.to_le_bytes());
    data.extend([0x31, 0, 1, 0]);
    data.extend(44100u32.to_le_bytes());
    data.extend(8957u32.to_le_bytes());
    data.extend([65, 0, 0, 0, 2, 0, 64, 1]);
    data.extend(b"fact");
    data.extend(4u32.to_le_bytes());
    data.extend(3199u32.to_le_bytes());
    data.extend(b"data");
    data.extend((payload.len() as u32).to_le_bytes());
    data.extend(payload);
    let out = audio::render(&data, 0, 100)?;
    let mut wav = hound::WavReader::new(Cursor::new(out))?;
    assert_eq!(wav.spec().sample_rate, 44100);
    assert_eq!(wav.duration(), 3199);
    assert!(wav.samples::<i16>().any(|v| v.unwrap() != 0));
    Ok(())
}

#[test]
fn preview_uses_playable_kiai_from_red_and_inherited_points() -> Result<()> {
    let chart = include_str!("../fixtures/timing.osu");
    assert_eq!(chart::parse(chart.as_bytes())?.kiai, None);
    let normal = chart.replace("5600,400,4,2,0,80,1,0", "5600,400,4,2,0,80,1,1");
    assert_eq!(chart::parse(normal.as_bytes())?.kiai, Some(5600.));
    let inherited = chart.replace(
        "5600,400",
        "100,-100,4,1,0,80,0,1
200,-100,4,1,0,80,0,0
2100,-100,4,1,0,80,0,1
2200,-100,4,1,0,80,0,0
4000,-100,4,1,0,80,0,9
5600,400",
    );
    assert_eq!(chart::parse(inherited.as_bytes())?.kiai, Some(4000.));
    let late = chart.replace(
        "[HitObjects]",
        "17000,-100,4,1,0,80,0,1

[HitObjects]",
    );
    assert_eq!(chart::parse(late.as_bytes())?.kiai, None);
    Ok(())
}

#[test]
fn blank_skin_exports_and_reopens_without_a_donor() -> Result<()> {
    let dir = tempdir()?;
    let lib = vec![Arc::new(Skin::blank()?)];
    let base = &lib[0];
    assert!(base.summary(0).items.is_empty());
    assert_eq!(base.files.len(), 1);
    let mut p = plan("original");
    p.ini.insert("Author".into(), "Artist".into());
    let path = dir.path().join("new.osk");
    assert_eq!(p.export(&lib, "My new skin", &path)?, 1);
    let reopened = skin::load(&path)?;
    assert_eq!(reopened.name, "My new skin");
    assert_eq!(reopened.summary(0).config["Author"], "Artist");
    assert!(reopened.items.is_empty());
    let folder = dir.path().join("folder");
    cleanup::save_folder(&p.output(&lib, "plain")?, &folder)?;
    assert_eq!(skin::load(&folder)?.name, "plain");
    let empty = tempdir()?;
    assert!(skin::load(empty.path()).is_err());
    Ok(())
}

#[test]
fn blank_skin_combines_loose_files_and_selected_donor_items() -> Result<()> {
    let dir = tempdir()?;
    let donor = demo::generate(false)?;
    let mut paths = Vec::new();
    for name in [
        "cursor.png",
        "cursor@2x.png",
        "normal-hitnormal.wav",
        "default-1.png",
    ] {
        let path = dir.path().join(name);
        fs::write(&path, donor.files[name].as_slice())?;
        paths.push(path.to_string_lossy().into_owned());
    }
    let elements = skin::load_elements(&paths)?;
    assert_eq!(elements.items.len(), 3);
    let lib = vec![
        Arc::new(donor),
        Arc::new(Skin::blank()?),
        Arc::new(elements),
    ];
    let mut p = plan("original");
    p.base = 1;
    for key in lib[2].items.keys() {
        p.edits.insert(
            key.clone(),
            Edit {
                source: Some(2),
                ..Default::default()
            },
        );
    }
    p.edits.insert(
        "image/approachcircle".into(),
        Edit {
            source: Some(0),
            ..Default::default()
        },
    );
    p.edits.get_mut("image/cursor").unwrap().target = Some("#22ff44".into());
    let out = dir.path().join("custom.osk");
    p.export(&lib, "new", &out)?;
    let skin = skin::load(&out)?;
    assert_eq!(skin.files.len(), 7);
    assert!(!skin.files.contains_key("hitcircle.png"));
    assert_eq!(
        skin.files["approachcircle.png"],
        lib[0].files["approachcircle.png"]
    );
    assert_eq!(
        skin.files["normal-hitnormal.wav"],
        lib[2].files["normal-hitnormal.wav"]
    );
    for name in ["cursor.png", "cursor@2x.png"] {
        assert_ne!(skin.files[name], lib[2].files[name]);
        assert_eq!(skin.files[name], p.item(&lib, "image/cursor")?[name]);
        assert_eq!(
            &fs::read(dir.path().join(name))?,
            lib[2].files[name].as_ref()
        );
    }
    assert!(skin::load_elements(&[paths[0].clone(), paths[0].clone()]).is_err());
    assert!(skin::load_elements(&[out.to_string_lossy().into_owned()]).is_err());
    Ok(())
}

#[test]
fn skins_collection_keeps_origins_and_exports_separate_archives() -> Result<()> {
    let tmp = tempdir()?;
    let root = tmp.path().join("Skins");
    let blue = root.join("Blue.2");
    let red = root.join("red");
    fs::create_dir_all(blue.join("Numbers"))?;
    fs::create_dir_all(&red)?;
    let config = b"[General]\nName: Same\n[Fonts]\nHitCirclePrefix: Numbers/Custom\n";
    for dir in [&blue, &red] {
        fs::write(dir.join("Skin.ini"), config)?;
    }
    fs::write(blue.join("Numbers/Custom-3.PNG"), b"digit")?;
    fs::write(blue.join("Cursor.PNG"), b"blue")?;
    fs::write(blue.join("Cursor@2x.png"), b"HD")?;
    fs::write(blue.join("Empty.png"), [])?;
    fs::write(red.join("cursor.png"), b"red")?;
    fs::write(
        red.join("normal-hitclap.wav"),
        audio::wav(&[0.5; 500], 44100, 1)?,
    )?;
    fs::create_dir(root.join("unused"))?;
    fs::create_dir(root.join(".hidden"))?;
    fs::write(root.join(".hidden/cursor.png"), b"no")?;
    fs::write(root.join("cover.png"), b"no")?;
    fs::create_dir(root.join("broken"))?;
    fs::write(root.join("broken/Skin.ini"), b"HitCirclePrefix: ../unsafe")?;

    let children = skin::collection(&root)?.unwrap();
    let (skins, skipped) = skin::import_folders(&children, None);
    assert_eq!(skipped, ["broken"]);
    let lib: Vec<_> = skins.into_iter().map(Arc::new).collect();
    assert_eq!(lib.len(), 2);
    assert_eq!(lib[0].name, "Blue.2");
    assert_eq!(lib[1].name, "red");
    assert_eq!(lib[0].summary(0).origin, Some("folder"));
    assert_eq!(lib[0].summary(0).count, 4);
    assert!(!lib[0].files.contains_key("cursor.png"));
    assert_eq!(
        lib[0].original_paths("digit/3")?,
        [&blue.join("Numbers/Custom-3.PNG").canonicalize()?]
    );
    assert_eq!(
        lib[0].original_paths("image/cursor")?,
        [
            &blue.join("Cursor.PNG").canonicalize()?,
            &blue.join("Cursor@2x.png").canonicalize()?
        ]
    );
    assert_eq!(
        lib[1].original_paths("sound/normal-hitclap")?,
        [&red.join("normal-hitclap.wav").canonicalize()?]
    );
    assert!(lib[0].original_paths("../secret").is_err());
    let mut mix = plan("original");
    mix.edits.insert(
        "image/cursor".into(),
        Edit {
            source: Some(1),
            ..Default::default()
        },
    );
    assert_eq!(mix.output(&lib, "Mix")?["cursor.png"].as_slice(), b"red");
    let out = tempdir()?;
    fs::write(out.path().join("Blue.2.osk"), b"preserved")?;
    for skin in &lib {
        skin.export_original(out.path())?;
    }
    assert_eq!(fs::read(out.path().join("Blue.2.osk"))?, b"preserved");
    let archive = out.path().join("Blue.2 (2).osk");
    let blue_saved = skin::load(&archive)?;
    assert_eq!(blue_saved.files["cursor.png"].as_slice(), b"blue");
    assert_eq!(blue_saved.files["skin.ini"].as_slice(), config);
    assert!(blue_saved.files.contains_key("numbers/custom-3.png"));
    assert_eq!(blue_saved.files.len(), 4);
    assert_eq!(blue_saved.original_paths("image/cursor")?, [&archive]);
    let red_saved = skin::load(&out.path().join("red.osk"))?;
    assert_eq!(red_saved.files["cursor.png"].as_slice(), b"red");
    assert!(!red_saved.files.contains_key("numbers/custom-3.png"));
    fs::remove_file(red.join("cursor.png"))?;
    assert!(lib[1].original_paths("image/cursor").is_err());
    assert!(lib[1].export_original(out.path()).is_err());
    Ok(())
}

#[test]
fn standalone_folder_and_loose_elements_keep_original_paths() -> Result<()> {
    let tmp = tempdir()?;
    let file = tmp.path().join("Cursor.PNG");
    fs::write(&file, b"cursor")?;
    fs::create_dir(tmp.path().join("extras"))?;
    fs::write(tmp.path().join("extras/file.png"), b"other")?;
    assert!(skin::collection(tmp.path())?.is_none());
    assert_eq!(skin::open_one(tmp.path(), None)?.snapshot()?.len(), 2);
    let loose = skin::load_elements(&[file.to_string_lossy().into_owned()])?;
    assert_eq!(loose.original_paths("image/cursor")?, [&file]);
    assert_eq!(loose.summary(0).origin, Some("files"));
    Ok(())
}

#[test]
fn folder_index_tracks_paths_without_copying_assets_or_duplicating_entries() -> Result<()> {
    let tmp = tempdir()?;
    let root = tmp.path().join("Skins");
    let dir = root.join("Alpha");
    let cache = tmp.path().join("indexes");
    fs::create_dir_all(dir.join("font"))?;
    fs::write(
        dir.join("skin.ini"),
        "[Fonts]\nScorePrefix: Font\\n\n[Mania]\nNoteImage0: Font\\note\n",
    )?;
    fs::write(dir.join("font/n-1.png"), "original-image-content")?;
    fs::write(dir.join("font/note-0.png"), "other")?;
    fs::write(dir.join("hitcircle.png"), "original-image-content")?;
    fs::write(dir.join("silent.wav"), audio::wav(&[], 44100, 1)?)?;
    let children = skin::collection(&root)?.unwrap();
    let lib = Library::default();
    let scan = || skin::import_folders(&children, Some(&cache));
    let (first, skipped) = scan();
    assert!(skipped.is_empty());
    assert_eq!(first[0].files.len(), 1);
    assert!(!first[0].snapshot()?.contains_key("silent.wav"));
    let batch = store_import(&lib, first, skipped);
    assert_eq!(batch.skins[0].groups["image/font/n-1"], "score");
    assert_eq!(batch.skins[0].groups["image/font/note-0"], "mania notes");
    let path = fs::read_dir(&cache)?.next().unwrap()?.path();
    let index = fs::read_to_string(&path)?;
    assert!(index.contains("hitcircle.png"));
    assert!(!index.contains("original-image-content") && !index.contains("NoteImage0"));
    let (second, skipped) = scan();
    let batch = store_import(&lib, second, skipped);
    assert_eq!(batch.duplicates, 1);
    assert!(batch.skins.is_empty());
    assert_eq!(lib.0.lock().unwrap().len(), 1);
    fs::write(dir.join("hitcircle.png"), "updated")?;
    fs::write(dir.join("skin.ini"), "[Fonts]\nHitCirclePrefix: font/n\n")?;
    let (reopened, _) = scan();
    assert_eq!(reopened[0].read("hitcircle.png")?.as_slice(), b"updated");
    assert!(reopened[0].items.contains_key("digit/1"));
    fs::rename(dir.join("font/n-1.png"), dir.join("font/n-2.png"))?;
    let (changed, _) = scan();
    assert!(changed[0].items.contains_key("digit/2"));
    assert!(!changed[0].items.contains_key("digit/1"));
    fs::write(&path, b"invalid cache")?;
    let (rebuilt, _) = scan();
    assert_eq!(rebuilt[0].items, changed[0].items);
    assert_eq!(fs::read_dir(&cache)?.count(), 1);
    Ok(())
}

#[test]
fn replacing_a_set_removes_unused_variants_only_from_the_export() -> Result<()> {
    let base = Skin::new(
        Files::from([
            ("hitcircle.png".into(), b"sd".to_vec().into()),
            ("hitcircle@2x.png".into(), b"hd".to_vec().into()),
            ("hitcircleoverlay.png".into(), b"old".to_vec().into()),
            ("hitcircleoverlay@2x.png".into(), b"old".to_vec().into()),
            ("extra/hitcircleoverlay.png".into(), b"keep".to_vec().into()),
            ("hit50-0.png".into(), b"old".to_vec().into()),
            ("hit50-1.png".into(), b"old".to_vec().into()),
        ]),
        "base",
    )?;
    let donor = Skin::new(
        Files::from([
            ("hitcircle.png".into(), b"new circle".to_vec().into()),
            ("hit50@2x.png".into(), b"new result".to_vec().into()),
        ]),
        "source",
    )?;
    let lib = [Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    for stem in [
        "hitcircle",
        "hitcircleoverlay",
        "hit50",
        "hit50-0",
        "hit50-1",
    ] {
        let key = format!("image/{stem}");
        let removed = !lib[1].items.contains_key(&key);
        mix.edits.insert(
            key,
            Edit {
                source: Some(1),
                removed,
                ..Default::default()
            },
        );
    }
    let tmp = tempdir()?;
    let path = tmp.path().join("mix.osk");
    mix.export(&lib, "mix", &path)?;
    let reopened = skin::load(&path)?;
    assert_eq!(reopened.files.len(), 4);
    assert_eq!(reopened.files["hit50@2x.png"].as_slice(), b"new result");
    assert_eq!(reopened.files["hitcircle.png"].as_slice(), b"new circle");
    assert_eq!(
        reopened.files["extra/hitcircleoverlay.png"].as_slice(),
        b"keep"
    );
    assert_eq!(lib[0].files.len(), 7);
    Ok(())
}

#[test]
fn mixed_circle_thumbnail_uses_selected_layers_and_custom_digits() -> Result<()> {
    let png = |color| {
        pixels::encode(
            &image::RgbaImage::from_pixel(18, 18, image::Rgba(color)),
            false,
        )
    };
    let base = Skin::new(
        Files::from([
            ("hitcircle.png".into(), png([255, 255, 255, 255])?.into()),
            ("hitcircleoverlay.png".into(), png([255, 0, 0, 255])?.into()),
            ("default-1.png".into(), png([0, 0, 255, 255])?.into()),
        ]),
        "base",
    )?;
    let donor = Skin::new(
        Files::from([
            (
                "skin.ini".into(),
                b"[Fonts]\nHitCirclePrefix: My/Num".to_vec().into(),
            ),
            ("hitcircle.png".into(), png([255, 255, 255, 255])?.into()),
            ("my/num-1.png".into(), png([0, 255, 0, 255])?.into()),
        ]),
        "source",
    )?;
    let lib = [Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    assert_eq!(
        mix.circle_sample(&lib)?.get_pixel(160, 160).0,
        [255, 0, 0, 255]
    );
    for key in ["image/hitcircle", "image/hitcircleoverlay", "digit/1"] {
        mix.edits.insert(
            key.to_owned(),
            Edit {
                source: Some(1),
                removed: key.ends_with("overlay"),
                ..Default::default()
            },
        );
    }
    let thumbnail = mix.circle_sample(&lib)?;
    assert_eq!(thumbnail.get_pixel(160, 160).0, [0, 255, 0, 255]);
    let out = mix.output(&lib, "mix")?;
    assert_eq!(
        thumbnail,
        circles::sample(&out, "default", pixels::rgb(&mix.recipe.combo)?)?
    );
    Ok(())
}

#[test]
fn song_select_uses_mixed_hd_and_omits_missing_controls() -> Result<()> {
    let sd = pixels::encode(&image::RgbaImage::new(77, 90), false)?;
    let hd = pixels::encode(&image::RgbaImage::new(154, 180), false)?;
    let base = Skin::new(
        Files::from([
            ("selection-mods.png".into(), sd.clone().into()),
            ("selection-random.png".into(), sd.clone().into()),
            ("unrelated.png".into(), b"unused".to_vec().into()),
        ]),
        "base",
    )?;
    let donor = Skin::new(
        Files::from([
            ("selection-mods@2x.png".into(), hd.clone().into()),
            ("menu-back-0.png".into(), sd.clone().into()),
            ("menu-back-1.png".into(), sd.into()),
        ]),
        "donor",
    )?;
    let lib = [Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    for stem in [
        "selection-mods",
        "selection-random",
        "menu-back-0",
        "menu-back-1",
    ] {
        mix.edits.insert(
            format!("image/{stem}"),
            Edit {
                source: Some(1),
                removed: stem == "selection-random",
                ..Default::default()
            },
        );
    }
    mix.ini
        .insert("SongSelectActiveText".into(), "#11aabb".into());
    let scene = mix.song_select(&lib)?;
    assert_eq!(scene.sprites.len(), 3);
    assert!(scene.sprites.contains_key("menu-back-1"));
    assert!(scene.sprites.contains_key("menu-back-0"));
    assert_eq!(scene.sprites["selection-mods"].url, uri(&hd));
    let json = serde_json::to_value(&scene)?;
    assert_eq!(json["sprites"]["selection-mods"]["width"], 77.0);
    assert_eq!(scene.config["SongSelectActiveText"], "#11aabb");
    Ok(())
}

#[test]
fn song_select_reads_the_mixed_silver_ss_without_exporting_default_art() -> Result<()> {
    let sd = pixels::encode(&image::RgbaImage::new(1, 1), false)?;
    let hd = pixels::encode(&image::RgbaImage::new(68, 82), false)?;
    let base = Skin::new(
        Files::from([
            ("ranking-xh-small.png".into(), sd.clone().into()),
            ("ranking-sh-small.png".into(), b"unrelated".to_vec().into()),
        ]),
        "base",
    )?;
    let donor = Skin::new(
        Files::from([("ranking-xh-small@2x.png".into(), hd.clone().into())]),
        "donor",
    )?;
    let lib = [Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    let key = "ranking-xh-small";
    assert_eq!(mix.song_select(&lib)?.sprites[key].url, uri(&sd));
    mix.edits.insert(
        format!("image/{key}"),
        Edit {
            source: Some(1),
            ..Default::default()
        },
    );
    let scene = mix.song_select(&lib)?;
    assert_eq!(scene.sprites[key].url, uri(&hd));
    assert_eq!(serde_json::to_value(&scene.sprites[key])?["width"], 34.);
    mix.edits.get_mut("image/ranking-xh-small").unwrap().removed = true;
    assert!(!mix.song_select(&lib)?.sprites.contains_key(key));
    assert!(!mix.output(&lib, "mix")?.keys().any(|p| p.starts_with(key)));
    Ok(())
}

#[test]
fn exporting_hitsounds_removes_every_missing_variant_only_in_the_mix() -> Result<()> {
    let wav = audio::wav(&[0.1; 128], 44100, 1)?;
    let base = Skin::new(
        Files::from([
            ("normal-hitnormal.wav".into(), wav.clone().into()),
            ("normal-hitnormal.ogg".into(), b"old".to_vec().into()),
            ("soft-hitclap.wav".into(), wav.clone().into()),
            ("menuhit.wav".into(), wav.clone().into()),
            ("sliderbar.wav".into(), wav.clone().into()),
        ]),
        "base",
    )?;
    let donor = Skin::new(
        Files::from([("drum-hitfinish.wav".into(), wav.clone().into())]),
        "donor",
    )?;
    let lib = [Arc::new(base), Arc::new(donor)];
    let mut mix = plan("original");
    for name in ["normal-hitnormal", "soft-hitclap", "drum-hitfinish"] {
        mix.edits.insert(
            format!("sound/{name}"),
            Edit {
                source: Some(1),
                removed: name != "drum-hitfinish",
                ..Default::default()
            },
        );
    }
    let dir = tempdir()?;
    let path = dir.path().join("mix.osk");
    mix.export(&lib, "mix", &path)?;
    let files = skin::load(&path)?.files;
    assert!(!files
        .keys()
        .any(|name| name.starts_with("normal-hitnormal.") || name.starts_with("soft-hitclap.")));
    assert_eq!(*files["drum-hitfinish.wav"], wav);
    assert_eq!(*files["menuhit.wav"], wav);
    assert_eq!(*files["sliderbar.wav"], wav);
    assert_eq!(lib[0].files.len(), 5);
    Ok(())
}

#[test]
fn preview_hud_keeps_the_frame_and_uses_only_explicit_combo_digits() -> Result<()> {
    let mut files = Files::new();
    let backdrop = image::Rgba([23, 23, 23, 152]);
    let mut bg = image::RgbaImage::from_pixel(2730, 158, backdrop);
    let panel = image::Rgba([0, 0, 0, 255]);
    for y in 0..84 {
        for x in 2090..2730 {
            bg.put_pixel(x, y, panel);
        }
    }
    bg.put_pixel(2150, 96, panel);
    let original = pixels::encode(&bg, false)?;
    files.insert("scorebar-bg@2x.png".into(), original.clone().into());
    let glyph = pixels::encode(&image::RgbaImage::new(32, 48), false)?;
    let layers = [
        "inputoverlay-key",
        "scorebar-marker",
        "scorebar-ki",
        "score-1",
        "scoreentry-1",
    ];
    for stem in layers {
        files.insert(format!("{stem}@2x.png"), glyph.clone().into());
    }
    let scene = viewer::scene(&files, "default")?;
    assert!(!scene.sprites.contains_key("combo-1"));
    for key in layers {
        assert_eq!(scene.sprites[key].url, uri(&glyph));
    }
    assert_eq!(*files["scorebar-bg@2x.png"], original);
    for y in 0..84 {
        for x in 2090..2730 {
            bg.put_pixel(x, y, backdrop);
        }
    }
    assert_eq!(
        scene.sprites["scorebar-bg"].url,
        uri(&pixels::encode(&bg, false)?)
    );
    files.insert(
        "skin.ini".into(),
        b"[Fonts]\nComboPrefix: score".to_vec().into(),
    );
    // A decorated panel is skin art, not a solid backdrop.
    let mut decorated = pixels::read(&original)?;
    decorated.put_pixel(2520, 20, image::Rgba([255; 4]));
    let art = pixels::encode(&decorated, false)?;
    files.insert("scorebar-bg@2x.png".into(), art.clone().into());
    let scene = viewer::scene(&files, "default")?;
    assert_eq!(scene.sprites["scorebar-bg"].url, uri(&art));
    assert_eq!(scene.sprites["combo-1"].url, uri(&glyph));
    Ok(())
}

#[test]
fn framerate_survives_other_edits_and_rejects_invalid_replacements() -> Result<()> {
    let mut files = Files::new();
    files.insert(
        "skin.ini".into(),
        b"[General]\nAnimationFramerate: -1\nAnimationFramerate:\nAnimationFrameRate: 48 // fps\n"
            .to_vec()
            .into(),
    );
    config::apply(&mut files, &BTreeMap::from([("Author".into(), "a".into())]))?;
    assert_eq!(config::read(&files)["AnimationFramerate"], "48");
    for bad in ["", "-1", "0", "1.25"] {
        assert!(config::apply(
            &mut files,
            &BTreeMap::from([("AnimationFramerate".into(), bad.into())])
        )
        .is_err());
        assert_eq!(config::read(&files)["AnimationFramerate"], "48");
    }
    config::apply(
        &mut files,
        &BTreeMap::from([("AnimationFramerate".into(), "30".into())]),
    )?;
    assert_eq!(skin::ini(&files).matches("AnimationFramerate:").count(), 1);
    assert_eq!(config::read(&files)["AnimationFramerate"], "30");
    Ok(())
}

#[test]
fn cleanup_respects_custom_glyphs_mania_frames_and_edited_prefixes() -> Result<()> {
    let config = r#"[General]
Name: referenced
[Fonts]
HitCirclePrefix: "Digits\HC"
ScorePrefix: fonts\score
ComboPrefix: fonts/nums
[Mania]
Keys: 4
NoteImage0: "mania\tap1.png" // custom note
KeyImage0D: mania/key@2x.png
[Mania]
Keys: 7
StageLeft: lane/left
[Custom]
Sprite: art/icon.png
"#;
    let mut files = Files::from([("skin.ini".into(), config.as_bytes().to_vec().into())]);
    for stem in [
        "digits/hc-1",
        "fonts/score-dot",
        "fonts/score-percent",
        "fonts/nums-x",
        "mania/tap1-0",
        "mania/tap1-7",
        "mania/key",
        "lane/left",
        "art/icon",
        "cursor",
        "hitcircle",
        "menu-back-3",
        "mania-note2h-2",
        "fruit-apple",
        "taiko-bar-left",
        "unknown",
        "sliderb-copy",
        "digits/old",
        "future/num-comma",
    ] {
        for suffix in [".png", "@2x.png"] {
            files.insert(format!("{stem}{suffix}"), vec![1].into());
        }
    }
    let mut p = plan("original");
    let extras = cleanup::candidates(&files, &p.ini);
    assert_eq!(
        extras.len(),
        8,
        "{:?}",
        extras.iter().map(|e| &e.path).collect::<Vec<_>>()
    );
    assert!(extras.iter().all(|file| file.review));
    p.ini.insert("ScorePrefix".into(), "future/num".into());
    let extras = cleanup::candidates(&files, &p.ini);
    assert_eq!(extras.len(), 6);
    let base = Skin::new(files, "skin")?;
    let summary = base.summary(0);
    assert!(base.items.contains_key("digit/1"));
    assert_eq!(summary.groups["image/mania/tap1-7"], "mania notes");
    assert_eq!(summary.groups["image/mania/key"], "mania keys");
    assert_eq!(summary.groups["image/fonts/nums-x"], "combo");
    let lib = vec![Arc::new(base)];
    p.excluded = extras.into_iter().map(|e| e.path).collect();
    let cleaned = p.output(&lib, "clean")?;
    assert!(cleaned.contains_key("future/num-comma@2x.png"));
    assert!(!cleaned.contains_key("unknown.png"));
    assert!(lib[0].files.contains_key("unknown.png"));
    p.excluded.push("future/num-comma.png".into());
    assert!(p.output(&lib, "protected").is_err());
    Ok(())
}

#[test]
fn single_circle_swap_preserves_overlay_digits_and_spacing_after_export() -> Result<()> {
    let mut base = demo::generate(false)?.files;
    let mut donor = demo::generate(true)?.files;
    let prefix = skin::value(&skin::ini(&base), "HitCirclePrefix")
        .unwrap_or_else(|| "default".to_string())
        .to_lowercase()
        .replace('\\', "/");
    base.insert("skin.ini".into(), format!("[General]\nHitCircleOverlayAboveNumber: 0\n[Fonts]\nHitCirclePrefix: {prefix}\nHitCircleOverlap: 17\n").into_bytes().into());
    donor.insert(
        "skin.ini".into(),
        b"[General]\nHitCircleOverlayAboveNumber: 1\n[Fonts]\nHitCircleOverlap: -4\n"
            .to_vec()
            .into(),
    );
    donor.insert(
        "hitcircle.png".into(),
        pixels::encode(
            &image::RgbaImage::from_pixel(128, 128, image::Rgba([22, 55, 88, 255])),
            false,
        )?
        .into(),
    );
    let lib = [
        Arc::new(Skin::new(base, "base")?),
        Arc::new(Skin::new(donor, "donor")?),
    ];
    let mut mix = plan("original");
    mix.edits.insert(
        "image/hitcircle".into(),
        Edit {
            source: Some(1),
            ..Default::default()
        },
    );
    let tmp = tempdir()?;
    let path = tmp.path().join("single.osk");
    mix.export(&lib, "single", &path)?;
    let reopened = skin::load(&path)?;
    assert_eq!(
        reopened.files["hitcircle.png"],
        lib[1].files["hitcircle.png"]
    );
    for key in ["image/hitcircleoverlay", "digit/1", "digit/0"] {
        for filename in &lib[0].items[key] {
            assert_eq!(reopened.files[filename], lib[0].files[filename]);
        }
    }
    assert_eq!(reopened.prefix, lib[0].prefix);
    let config = skin::ini(&reopened.files);
    assert_eq!(
        skin::value(&config, "HitCircleOverlap").as_deref(),
        Some("17")
    );
    assert_eq!(
        skin::value(&config, "HitCircleOverlayAboveNumber").as_deref(),
        Some("0")
    );
    Ok(())
}

#[test]
fn offline_preview_has_default_score_and_all_sample_banks_without_skin_files() -> Result<()> {
    let lib = vec![Arc::new(Skin::blank()?)];
    let mix = plan("original");
    let scene = mix.clone().preview_scene(&lib)?;
    for glyph in [
        "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "percent", "dot", "x",
    ] {
        assert!(
            scene.sprites.contains_key(&format!("score-{glyph}")),
            "{glyph}"
        );
    }
    assert!(!scene.sprites.contains_key("combo-1"));
    let zero = serde_json::to_value(&scene.sprites["score-0"])?;
    assert_eq!(
        (zero["width"].as_f64(), zero["height"].as_f64()),
        (Some(33.), Some(46.))
    );
    for bank in ["normal", "soft", "drum"] {
        for sound in [
            "hitnormal",
            "hitwhistle",
            "hitfinish",
            "hitclap",
            "slidertick",
        ] {
            let key = format!("sound/{bank}-{sound}");
            let bytes = preview_assets::sample(&mix, &lib, &key)?;
            let wav = audio::render(&bytes, 0, 100)?;
            assert!(wav[44..].iter().any(|&v| v != 0), "{key}");
            if let Some(dir) = std::env::var_os("MIXXER_PROOF_DIR") {
                fs::create_dir_all(&dir)?;
                fs::write(Path::new(&dir).join(format!("{bank}-{sound}.wav")), bytes)?;
            }
        }
    }
    if let Some(dir) = std::env::var_os("MIXXER_PROOF_DIR") {
        let data = serde_json::json!({"scene":scene, "chart":chart::read(5840774)?});
        fs::write(
            Path::new(&dir).join("offline.json"),
            serde_json::to_vec(&data)?,
        )?;
    }
    assert!(lib[0].items.is_empty());
    assert_eq!(
        mix.output(&lib, "blank")?.keys().collect::<Vec<_>>(),
        ["skin.ini"]
    );
    Ok(())
}

#[test]
fn missing_samples_never_revive_base_audio_or_override_silent_files() -> Result<()> {
    let silent = audio::wav(&[0.; 400], 44100, 1)?;
    let key = "sound/normal-hitnormal";
    let base = Skin::new(
        Files::from([("normal-hitnormal.wav".into(), silent.clone().into())]),
        "base",
    )?;
    let lib = vec![Arc::new(base), Arc::new(Skin::blank()?)];
    let mut mix = plan("original");
    let custom = preview_assets::sample(&mix, &lib, key)?;
    assert_eq!(custom, audio::render(&silent, 0, 100)?);
    let blank = preview_assets::sample(&mix, &lib[1..], key)?;
    assert_ne!(blank, custom);
    mix.edits.insert(
        key.into(),
        Edit {
            source: Some(1),
            ..Default::default()
        },
    );
    assert_eq!(preview_assets::sample(&mix, &lib, key)?, blank);
    mix.edits.get_mut(key).unwrap().removed = true;
    assert_eq!(preview_assets::sample(&mix, &lib, key)?, blank);
    assert!(!mix
        .output(&lib, "copy")?
        .contains_key("normal-hitnormal.wav"));
    Ok(())
}

#[cfg(legacy_preview)]
#[test]
fn preview_supplies_missing_layers_and_samples_without_exporting_them() -> Result<()> {
    let lib = vec![Arc::new(Skin::blank()?)];
    let plan = plan("original");
    let scene = plan.clone().preview_scene(&lib)?;
    for name in [
        "hitcircle",
        "hitcircleoverlay",
        "digit-1",
        "score-percent",
        "cursor",
        "cursortrail",
        "cursormiddle",
        "scorebar-bg",
        "sliderb:0",
        "sliderb:9",
        "followpoint",
        "spinner-bottom",
        "approachcircle",
    ] {
        assert!(scene.sprites.contains_key(name), "{name}");
    }
    assert_eq!(
        serde_json::to_value(&scene.sprites["hitcircle"])?["width"],
        128.
    );
    assert_eq!(
        serde_json::to_value(&scene.sprites["digit-1"])?["height"],
        50.
    );
    let sample = preview_assets::sample(&plan, &lib, "sound/normal-hitnormal")?;
    assert!(audio::render(&sample, 0, 100)?.len() > 100);
    assert!(lib[0].items.is_empty());
    let dir = tempdir()?;
    let out = dir.path().join("blank.osk");
    plan.export(&lib, "blank", &out)?;
    let skin = skin::load(&out)?;
    assert_eq!(skin.files.len(), 1);
    assert!(skin.files.contains_key("skin.ini"));
    if let Some(dir) = std::env::var_os("MIXXER_PROOF_DIR") {
        fs::create_dir_all(&dir)?;
        let data = serde_json::json!({"scene":scene, "chart":chart::read(5840774)?});
        fs::write(
            Path::new(&dir).join("legacy.json"),
            serde_json::to_vec(&data)?,
        )?;
        fs::write(Path::new(&dir).join("legacy-normal.wav"), sample)?;
    }
    Ok(())
}

#[test]
fn custom_sd_transparency_animation_prefix_and_audio_win_over_legacy() -> Result<()> {
    let transparent = pixels::encode(&image::RgbaImage::new(1, 1), false)?;
    let sample = audio::wav(&[0.15; 400], 44100, 1)?;
    let mut files = Files::new();
    for name in [
        "cursor",
        "hitcircleoverlay",
        "sliderb0",
        "font/h-1",
        "hud/s-5",
        "followpoint-0",
    ] {
        files.insert(format!("{name}.png"), transparent.clone().into());
    }
    files.insert(
        "skin.ini".into(),
        b"[Fonts]\nHitCirclePrefix: font/h\nScorePrefix: hud/s\n"
            .to_vec()
            .into(),
    );
    files.insert("normal-hitnormal.wav".into(), sample.clone().into());
    let lib = vec![Arc::new(Skin::new(files, "custom")?)];
    let plan = plan("original");
    let scene = plan.clone().preview_scene(&lib)?;
    for name in [
        "cursor",
        "hitcircleoverlay",
        "sliderb:0",
        "digit-1",
        "score-5",
        "followpoint:0",
    ] {
        assert_eq!(scene.sprites[name].url, uri(&transparent), "{name}");
    }
    for name in [
        "cursormiddle",
        "sliderb:1",
        "sliderb-nd",
        "sliderb-spec",
        "followpoint",
    ] {
        assert!(!scene.sprites.contains_key(name), "{name}");
    }
    #[cfg(legacy_preview)]
    assert_eq!(
        serde_json::to_value(&scene.sprites["digit-0"])?["width"],
        35.
    );
    assert_eq!(
        serde_json::to_value(&scene.sprites["score-0"])?["width"],
        33.
    );
    assert_eq!(
        preview_assets::sample(&plan, &lib, "sound/normal-hitnormal")?,
        audio::render(&sample, 0, 100)?
    );
    assert_eq!(plan.output(&lib, "copy")?.len(), lib[0].files.len());
    Ok(())
}

#[cfg(legacy_preview)]
#[test]
fn legacy_demo_works_as_base_and_donor_without_changing_the_fallback() -> Result<()> {
    let lib = Library::default();
    let demos = store_import(&lib, demo::library()?, vec![]).skins;
    let names: Vec<_> = demos.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["violet hour", "sea glass", "osu! default"]);
    let skins = lib.0.lock().unwrap();
    let default = &skins[2];
    for key in [
        "image/hitcircle",
        "digit/1",
        "image/hit50",
        "sound/normal-sliderslide",
        "sound/combobreak",
    ] {
        assert!(default.items.contains_key(key), "{key}");
    }
    let tmp = tempdir()?;
    let mut mix = plan("original");
    mix.base = demos[2].id;
    let path = tmp.path().join("base.osk");
    mix.export(&skins, "legacy mix", &path)?;
    let exported = skin::load(&path)?;
    for (path, data) in &default.files {
        if path != "skin.ini" {
            assert_eq!(exported.files[path].as_slice(), data.as_slice(), "{path}");
        }
    }
    mix.base = 0;
    for key in ["image/cursor", "sound/normal-hitnormal"] {
        mix.edits.insert(
            key.into(),
            Edit {
                source: Some(demos[2].id),
                ..Default::default()
            },
        );
    }
    let path = tmp.path().join("cursor.osk");
    mix.export(&skins, "borrowed", &path)?;
    let exported = skin::load(&path)?;
    for name in ["cursor@2x.png", "normal-hitnormal.wav"] {
        assert_eq!(exported.files[name], default.files[name]);
    }
    assert_eq!(
        exported.files["hitcircle.png"],
        skins[0].files["hitcircle.png"]
    );
    assert!(!exported.files.contains_key("combobreak.mp3"));
    assert!(mix
        .clone()
        .preview_scene(&skins)?
        .sprites
        .contains_key("cursor"));
    Ok(())
}

#[test]
fn short_animation_export_drops_base_frames_and_resolution_variants() -> Result<()> {
    let mut base = Files::new();
    for name in [
        "hit0.png",
        "hit0-0.png",
        "hit0-0@2x.png",
        "hit0-1.png",
        "hit0-2.png",
        "hit0-10@2x.png",
        "hit100-0.png",
        "backup/hit0-2.png",
    ] {
        base.insert(name.into(), b"old".to_vec().into());
    }
    let mut donor = Files::new();
    for name in ["hit0-0.png", "hit0-1@2x.png"] {
        donor.insert(name.into(), b"new".to_vec().into());
    }
    let lib = [
        Arc::new(Skin::new(base.clone(), "base")?),
        Arc::new(Skin::new(donor, "short")?),
    ];
    let mut mix = plan("original");
    for stem in ["hit0", "hit0-0", "hit0-1", "hit0-2", "hit0-10"] {
        mix.edits.insert(
            format!("image/{stem}"),
            Edit {
                source: Some(1),
                removed: !matches!(stem, "hit0-0" | "hit0-1"),
                ..Default::default()
            },
        );
    }
    let dir = tempdir()?;
    let path = dir.path().join("short.osk");
    mix.export(&lib, "short", &path)?;
    let reopened = skin::load(&path)?;
    let names: Vec<_> = reopened
        .files
        .keys()
        .filter(|k| k.starts_with("hit0"))
        .map(String::as_str)
        .collect();
    assert_eq!(names, ["hit0-0.png", "hit0-1@2x.png"]);
    for name in names {
        assert_eq!(reopened.files[name].as_slice(), b"new");
    }
    for name in ["hit100-0.png", "backup/hit0-2.png"] {
        assert_eq!(reopened.files[name], base[name]);
    }
    assert_eq!(lib[0].files, base);
    Ok(())
}

#[test]
fn results_use_offline_score_and_keep_fallbacks_out_of_the_export() -> Result<()> {
    let lib = [Arc::new(Skin::blank()?)];
    let mix = plan("original");
    let scene = mix.results(&lib)?;
    assert_eq!(scene.sprites.len(), preview_assets::SCORE_GLYPHS.len());
    for glyph in preview_assets::SCORE_GLYPHS {
        assert!(scene.sprites[&format!("score-{glyph}")]
            .url
            .starts_with("data:image/png"));
    }
    assert_eq!(scene.config["Version"], "latest");
    let dir = tempdir()?;
    let path = dir.path().join("empty.osk");
    mix.export(&lib, "empty", &path)?;
    assert!(skin::load(&path)?.files.keys().all(|p| p == "skin.ini"));
    if let Some(dir) = std::env::var_os("MIXXER_PROOF_DIR") {
        fs::create_dir_all(&dir)?;
        fs::write(
            Path::new(&dir).join("results.json"),
            serde_json::to_vec(&scene)?,
        )?;
    }
    Ok(())
}

#[test]
fn results_respect_mixed_glyphs_hd_transparent_removals_and_frame_zero() -> Result<()> {
    let sd = pixels::encode(&image::RgbaImage::new(1, 1), false)?;
    let hd = pixels::encode(&image::RgbaImage::new(154, 180), false)?;
    let base = Skin::new(
        Files::from([
            ("ranking-x.png".into(), sd.clone().into()),
            ("ranking-panel.png".into(), sd.clone().into()),
            ("ranking-perfect.png".into(), sd.clone().into()),
            ("hit300-0.png".into(), sd.clone().into()),
            ("hit300-1.png".into(), b"unused".to_vec().into()),
            ("cursor.png".into(), b"unused".to_vec().into()),
            ("score-0.png".into(), b"unused".to_vec().into()),
        ]),
        "base",
    )?;
    let other = Skin::new(
        Files::from([
            ("ranking-x.png".into(), sd.clone().into()),
            ("ranking-x@2x.png".into(), hd.clone().into()),
            ("fonts/n-1.png".into(), sd.clone().into()),
            ("menu-back-0.png".into(), sd.clone().into()),
        ]),
        "other",
    )?;
    let lib = [Arc::new(base), Arc::new(other)];
    let mut mix = plan("original");
    mix.ini.insert("ScorePrefix".into(), "Fonts\\N".into());
    mix.ini.insert("ScoreOverlap".into(), "3".into());
    for stem in ["ranking-x", "ranking-perfect", "fonts/n-1", "menu-back-0"] {
        mix.edits.insert(
            format!("image/{stem}"),
            Edit {
                source: Some(1),
                removed: stem == "ranking-perfect",
                ..Default::default()
            },
        );
    }
    let scene = mix.results(&lib)?;
    assert_eq!(scene.config["ScoreOverlap"], "3");
    assert_eq!(scene.sprites["ranking-x"].url, uri(&hd));
    assert_eq!(
        serde_json::to_value(&scene)?["sprites"]["ranking-x"]["width"],
        77.0
    );
    for k in ["score-1", "hit300-0", "ranking-panel", "menu-back-0"] {
        assert_eq!(scene.sprites[k].url, uri(&sd));
    }
    assert!(!scene.sprites.contains_key("ranking-perfect"));
    assert!(!scene.sprites.contains_key("hit300-1"));
    assert!(scene.sprites.contains_key("score-0"));
    Ok(())
}
