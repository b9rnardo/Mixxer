//! osu!standard circle recipes. Both the preview and archive consume the converted files.
use crate::{
    pixels::{self, combo_color, encode, read},
    skin::{self, Files},
};
use anyhow::{ensure, Context, Result};
use image::{
    imageops::{overlay, resize, FilterType},
    Rgba, RgbaImage,
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Clone)]
pub struct Recipe {
    pub mode: String,
    pub dots: bool,
    pub combo: String,
}
#[derive(Serialize)]
pub struct Proof {
    pub circles: Vec<String>,
    pub sliders: Vec<String>,
    pub overlap: i32,
}

fn filename(stem: &str, scale: u32) -> String {
    format!("{stem}{}.png", if scale == 2 { "@2x" } else { "" })
}
fn layer(files: &Files, stem: &str, scale: u32) -> Result<Option<RgbaImage>> {
    for s in [scale, 3 - scale] {
        if let Some(data) = files.get(&filename(stem, s)) {
            let img = read(data).with_context(|| format!("Cannot read {stem}."))?;
            ensure!(
                img.width().max(img.height()) <= 2048,
                "Circle layer too large."
            );
            return Ok(Some(if s == scale {
                img
            } else {
                scaled(&img, scale as f32 / s as f32)
            }));
        }
    }
    Ok(None)
}
fn scaled(img: &RgbaImage, f: f32) -> RgbaImage {
    let dim = |n: u32| ((n as f32 * f).round() as u32).max(1);
    resize(
        img,
        dim(img.width()),
        dim(img.height()),
        FilterType::Lanczos3,
    )
}
fn center(dst: &mut RgbaImage, src: &RgbaImage) {
    overlay(
        dst,
        src,
        (dst.width() as i64 - src.width() as i64) / 2,
        (dst.height() as i64 - src.height() as i64) / 2,
    )
}
fn dot(s: u32) -> RgbaImage {
    let d = 12 * s;
    RgbaImage::from_fn(d, d, |x, y| {
        let r = d as f32 / 2.;
        let a = (r + 0.5 - (x as f32 + 0.5 - r).hypot(y as f32 + 0.5 - r)).clamp(0., 1.);
        Rgba([255, 255, 255, (a * 255.) as u8])
    })
}
pub fn convert(files: &mut Files, prefix: &str, r: &Recipe) -> Result<()> {
    if r.mode == "original" {
        return Ok(());
    }
    ensure!(
        matches!(r.mode.as_str(), "insta-fade" | "triple stack"),
        "Invalid circle mode."
    );
    let color = pixels::rgb(&r.combo)?;
    let original = files.clone();
    let stems = [
        "hitcircle",
        "hitcircleoverlay",
        "sliderstartcircle",
        "sliderstartcircleoverlay",
    ];
    let hd = stems.iter().any(|k| files.contains_key(&filename(k, 2)))
        || (0..10).any(|i| files.contains_key(&filename(&format!("{prefix}-{i}"), 2)));
    let best = if hd { 2 } else { 1 };
    let mut size = 0;
    for k in ["hitcircle", "hitcircleoverlay"] {
        let img = layer(files, k, best)?
            .with_context(|| format!("Conversion needs {k}.png or its @2x variant."))?;
        ensure!(
            img.pixels().any(|p| p[3] > 0),
            "{k} is transparent. Start with an unconverted skin."
        );
        size = size.max((img.width().max(img.height()) * 5).div_ceil(4 * best))
    }
    ensure!((1..=1024).contains(&size), "Invalid circle size.");
    for s in 1..=best {
        let mut combined = RgbaImage::new(size * s, size * s);
        for k in &stems[..2] {
            let mut img = layer(&original, k, s)?.unwrap();
            if *k == "hitcircle" {
                combo_color(&mut img, color)
            }
            center(&mut combined, &scaled(&img, 1.25));
        }
        for i in 0..10 {
            let stem = format!("{prefix}-{i}");
            let mut digit = RgbaImage::new(size * s, size * s);
            if i != 0 {
                digit = combined.clone();
                let label = if r.dots {
                    dot(s)
                } else {
                    layer(&original, &stem, s)?.with_context(|| {
                        format!("Missing {stem}.png. Choose dots to generate labels.")
                    })?
                };
                center(&mut digit, &label)
            }
            files.insert(filename(&stem, s), encode(&digit, false)?.into());
        }
        for (i, k) in stems.iter().enumerate() {
            let img = if r.mode == "insta-fade" {
                RgbaImage::new(1, 1)
            } else if let Some(layer) =
                layer(&original, k, s)?.filter(|im| im.pixels().any(|p| p[3] > 0))
            {
                layer
            } else {
                layer(&original, stems[i % 2], s)?.unwrap()
            };
            files.insert(filename(k, s), encode(&img, false)?.into());
        }
    }
    let [red, g, b] = color;
    let mut config = skin::update(
        &skin::ini(files),
        "[Fonts]",
        &[("HitCircleOverlap", size.to_string())],
    );
    let mut fields = vec![("Combo1", format!("{red},{g},{b}"))];
    for k in [
        "Combo2", "Combo3", "Combo4", "Combo5", "Combo6", "Combo7", "Combo8",
    ] {
        fields.push((k, String::new()))
    }
    config = skin::update(&config, "[Colours]", &fields);
    // Keep embedded numbers visible even on skins with an opaque rim.
    config = skin::update(
        &config,
        "[General]",
        &[("HitCircleOverlayAboveNumber", "0".into())],
    );
    files.insert("skin.ini".into(), config.into_bytes().into());
    Ok(())
}

// One short, straight, single-span slider just before the head is hit.
// HD sampling uses 2 pixels per SD unit for both the track and skin layers.
const WIDTH: u32 = 640;
const HEIGHT: u32 = 320;
const HEAD: i64 = 160;
const TAIL: i64 = 480;

fn track(ini: &str, combo: [u8; 3]) -> RgbaImage {
    let color = skin::color(ini, "SliderTrackOverride").unwrap_or(combo);
    let [r, g, b] = skin::color(ini, "SliderBorder").unwrap_or([255; 3]);
    // At HD scale the radius is 128px including a 10px shadow and
    // a 14px opaque border. Interpolate the fill across the inner 104px.
    let channel = |v: u8, t: f32| {
        let c = v as f32;
        let edge = c / 1.1;
        let middle = (c * 1.125 + 63.75).min(255.);
        (edge + (middle - edge) * t).round() as u8
    };
    RgbaImage::from_fn(WIDTH, HEIGHT, |x, y| {
        let x = x as f32 + 0.5;
        let dx = x - x.clamp(HEAD as f32, TAIL as f32);
        let dy = y as f32 + 0.5 - HEIGHT as f32 / 2.;
        let radius = (dx * dx + dy * dy).sqrt();
        if radius >= 118. {
            return Rgba([0, 0, 0, ((128. - radius).max(0.) * 6.375).round() as u8]);
        }
        if radius >= 104. {
            return Rgba([r, g, b, 255]);
        }
        let t = 1. - radius / 104.;
        Rgba([
            channel(color[0], t),
            channel(color[1], t),
            channel(color[2], t),
            179,
        ])
    })
}

fn place(canvas: &mut RgbaImage, texture: &RgbaImage, x: i64) {
    overlay(
        canvas,
        texture,
        x - texture.width() as i64 / 2,
        (HEIGHT as i64 - texture.height() as i64) / 2,
    );
}

struct CircleLayers {
    fill: Option<RgbaImage>,
    rim: Option<RgbaImage>,
}
impl CircleLayers {
    fn load(files: &Files, stem: &str, combo: [u8; 3]) -> Result<Self> {
        // A custom endpoint with no overlay intentionally has no rim.
        let stem =
            if files.contains_key(&filename(stem, 1)) || files.contains_key(&filename(stem, 2)) {
                stem
            } else {
                "hitcircle"
            };
        let mut fill = layer(files, stem, 2)?;
        if let Some(img) = fill.as_mut() {
            combo_color(img, combo);
        }
        let rim = layer(files, &format!("{stem}overlay"), 2)?;
        Ok(Self { fill, rim })
    }
    fn paint(&self, canvas: &mut RgbaImage, x: i64, number: Option<&RgbaImage>, above: bool) {
        if let Some(fill) = &self.fill {
            place(canvas, fill, x);
        }
        let (first, last) = if above {
            (number, self.rim.as_ref())
        } else {
            (self.rim.as_ref(), number)
        };
        for layer in [first, last].into_iter().flatten() {
            place(canvas, layer, x);
        }
    }
}

// The mix picker only needs one circle, not a full folder snapshot or slider proof.
pub fn sample(files: &Files, prefix: &str, combo: [u8; 3]) -> Result<RgbaImage> {
    let circle = CircleLayers::load(files, "hitcircle", combo)?;
    let digit = layer(files, &format!("{prefix}-1"), 2)?.map(|img| scaled(&img, 0.8));
    let mut out = RgbaImage::new(HEIGHT, HEIGHT);
    circle.paint(
        &mut out,
        HEIGHT as i64 / 2,
        digit.as_ref(),
        overlay_above(&skin::ini(files)),
    );
    Ok(out)
}

fn overlay_above(ini: &str) -> bool {
    skin::value(ini, "HitCircleOverlayAboveNumber")
        .or_else(|| skin::value(ini, "HitCircleOverlayAboveNumer"))
        .as_deref()
        != Some("0")
}

pub fn proof(files: &Files, prefix: &str, r: &Recipe) -> Result<Proof> {
    let ini = skin::ini(files);
    let overlap = skin::value(&ini, "HitCircleOverlap")
        .and_then(|v| v.parse::<i32>().ok())
        .unwrap_or(-2)
        .clamp(-2048, 2048);
    let above = overlay_above(&ini);
    let combo = pixels::rgb(&r.combo)?;
    let circle = CircleLayers::load(files, "hitcircle", combo)?;
    let head = CircleLayers::load(files, "sliderstartcircle", combo)?;
    let tail = CircleLayers::load(files, "sliderendcircle", combo)?;
    let mut body = track(&ini, combo);
    tail.paint(&mut body, TAIL, None, above);
    let mut circles = Vec::new();
    let mut sliders = Vec::new();
    let mut glyphs = std::collections::BTreeMap::new();
    for digit in ['0', '1', '9'] {
        if let Some(img) = layer(files, &format!("{prefix}-{digit}"), 2)? {
            glyphs.insert(digit, scaled(&img, 0.8));
        }
    }
    for label in ["9", "10", "11"] {
        let digits: Vec<_> = label.chars().filter_map(|c| glyphs.get(&c)).collect();
        let gap = (overlap as f32 * 1.6).round() as i64;
        let width = digits.iter().map(|d| d.width() as i64).sum::<i64>()
            - gap * digits.len().saturating_sub(1) as i64;
        let mut number = RgbaImage::new(HEIGHT, HEIGHT);
        let mut x = (HEIGHT as i64 - width) / 2;
        for d in digits {
            overlay(&mut number, d, x, (HEIGHT as i64 - d.height() as i64) / 2);
            x += d.width() as i64 - gap;
        }
        let mut single = RgbaImage::new(WIDTH, HEIGHT);
        circle.paint(&mut single, WIDTH as i64 / 2, Some(&number), above);
        circles.push(crate::uri(&encode(&single, false)?));
        let mut slider = body.clone();
        head.paint(&mut slider, HEAD, Some(&number), above);
        sliders.push(crate::uri(&encode(&slider, false)?));
    }
    Ok(Proof {
        circles,
        sliders,
        overlap,
    })
}
