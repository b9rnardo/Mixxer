//! Demo library for exploring the editor.
use crate::{
    audio, pixels,
    skin::{Files, Skin},
};
use anyhow::Result;
use image::{Rgba, RgbaImage};

pub fn library() -> Result<Vec<Skin>> {
    let mut demos = vec![generate(false)?, generate(true)?];
    demos.extend(crate::preview_assets::demo_skin()?);
    Ok(demos)
}

pub fn generate(alt: bool) -> Result<Skin> {
    let mut files = Files::new();
    let (name, combo, color) = if alt {
        ("sea glass", "93,214,187", [131, 246, 216])
    } else {
        ("violet hour", "164,148,252", [211, 193, 255])
    };
    files.insert("skin.ini".into(),format!("[General]\nName: {name}\nAuthor: Mixxer\nVersion: latest\n[Colours]\nCombo1: {combo}\n[Fonts]\nHitCirclePrefix: default\nHitCircleOverlap: 2\n").into_bytes().into());
    for (k, d, r, w, c) in [
        ("hitcircle", 120, 57., 57., [255; 3]),
        (
            "hitcircleoverlay",
            120,
            58.,
            if alt { 6. } else { 3. },
            color,
        ),
        ("approachcircle", 126, 61., 2., [255; 3]),
        ("cursor", 32, 14., if alt { 14. } else { 5. }, color),
        ("cursortrail", 22, 9., 9., color),
        ("sliderscorepoint", 24, 10., 3., color),
    ] {
        for s in 1..=2 {
            let img = RgbaImage::from_fn(d * s, d * s, |x, y| {
                let delta = |n: u32| (n as f32 + 0.5) / s as f32 - d as f32 / 2.;
                let dist = delta(x).hypot(delta(y));
                let edge = ((r - dist).min(if w == r { 1. } else { dist - r + w }) * s as f32
                    + 0.5)
                    .clamp(0., 1.);
                let a = if k == "hitcircle" {
                    if alt {
                        0.38
                    } else {
                        0.2 + 0.62 * dist / r
                    }
                } else {
                    1.
                };
                Rgba([c[0], c[1], c[2], (255. * edge * a) as u8])
            });
            files.insert(
                format!("{k}{}.png", if s == 2 { "@2x" } else { "" }),
                pixels::encode(&img, false)?.into(),
            );
        }
    }
    for (i, bits) in [
        0o75557, 0o26227, 0o71747, 0o71717, 0o55711, 0o74717, 0o74757, 0o71111, 0o75757, 0o75717,
    ]
    .iter()
    .enumerate()
    {
        let digit = RgbaImage::from_fn(24, 36, |x, y| {
            let on = x >= 3
                && y >= 3
                && x < 21
                && y < 33
                && bits & (1 << (14 - ((y - 3) / 6 * 3 + (x - 3) / 6))) != 0;
            Rgba([255, 255, 255, if on { 255 } else { 0 }])
        });
        files.insert(
            format!("default-{i}.png"),
            pixels::encode(&digit, false)?.into(),
        );
    }
    for (i, set) in ["normal", "soft", "drum"].iter().enumerate() {
        for (j, hit) in ["normal", "whistle", "finish", "clap"].iter().enumerate() {
            let hz = if alt { 550. } else { 330. } + 90. * i as f32 + 180. * j as f32;
            let samples: Vec<_> = (0..12000)
                .map(|n| {
                    let t = n as f32 / 44100.;
                    let p = t * hz * std::f32::consts::TAU;
                    (p.sin() * 0.6 + (p * 2.1).sin() * 0.23) * (-t * (22. + j as f32 * 7.)).exp()
                })
                .collect();
            files.insert(
                format!("{set}-hit{hit}.wav"),
                audio::wav(&samples, 44100, 1)?.into(),
            );
        }
    }
    Skin::new(files, name)
}
