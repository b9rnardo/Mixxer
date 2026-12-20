//! Generate transparent, supersampled combo digits from local font outlines.
use crate::{
    pixels,
    skin::{self, Files},
};
use anyhow::{ensure, Context, Result};
use fontdb::{Database, Source};
use image::{imageops, GrayImage, Luma, Pixel, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::{
    path::Path,
    sync::{Arc, Mutex, OnceLock},
};
use tiny_skia::{FillRule, Paint, PathBuilder, Pixmap, Transform};

#[derive(Clone, Deserialize)]
pub struct Settings {
    pub font: String,
    pub size: u32,
    pub gap: i32,
    pub fill: String,
    pub gradient: Option<Gradient>,
    pub shadow: Option<Shadow>,
}
#[derive(Clone, Deserialize)]
pub struct Gradient {
    pub color: String,
    pub angle: i32,
    pub scale: u32,
}
#[derive(Clone, Deserialize)]
pub struct Shadow {
    pub color: String,
    pub opacity: u32,
    pub angle: i32,
    pub distance: u32,
    pub spread: u32,
    pub blur: u32,
}

#[derive(Serialize)]
pub struct Font {
    pub id: String,
    pub name: String,
    pub external: bool,
}
static DB: OnceLock<Mutex<Database>> = OnceLock::new();
fn database() -> std::sync::MutexGuard<'static, Database> {
    DB.get_or_init(|| {
        let mut db = Database::new();
        db.load_system_fonts();
        Mutex::new(db)
    })
    .lock()
    .unwrap_or_else(|e| e.into_inner())
}
fn info(face: &fontdb::FaceInfo) -> Font {
    Font {
        id: face.id.to_string(),
        name: face.post_script_name.clone(),
        external: matches!(face.source, Source::Binary(_)),
    }
}
pub fn fonts() -> Vec<Font> {
    let db = database();
    let mut fonts: Vec<_> = db
        .faces()
        .filter(|f| !f.post_script_name.starts_with('.'))
        .map(info)
        .collect();
    fonts.sort_by_cached_key(|f| f.name.to_lowercase());
    fonts
}
pub fn add_font(path: &Path) -> Result<Vec<Font>> {
    ensure!(
        path.extension()
            .and_then(|v| v.to_str())
            .is_some_and(|v| matches!(v.to_lowercase().as_str(), "ttf" | "otf" | "ttc" | "otc")),
        "Choose a TrueType or OpenType font."
    );
    let meta = path.metadata()?;
    ensure!(
        meta.is_file() && meta.len() <= 64 * 1024 * 1024,
        "Choose a font file up to 64 MiB."
    );
    let data = std::fs::read(path)?;
    let mut db = database();
    let ids = db.load_font_source(Source::Binary(Arc::new(data)));
    ensure!(!ids.is_empty(), "Unable to read this font.");
    Ok(ids.iter().filter_map(|id| db.face(*id).map(info)).collect())
}

struct Outline(PathBuilder);
impl ttf_parser::OutlineBuilder for Outline {
    fn move_to(&mut self, x: f32, y: f32) {
        self.0.move_to(x, -y)
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.0.line_to(x, -y)
    }
    fn quad_to(&mut self, x: f32, y: f32, u: f32, v: f32) {
        self.0.quad_to(x, -y, u, -v)
    }
    fn curve_to(&mut self, x: f32, y: f32, u: f32, v: f32, a: f32, b: f32) {
        self.0.cubic_to(x, -y, u, -v, a, -b)
    }
    fn close(&mut self) {
        self.0.close()
    }
}
// Render a small interface label at 2x. Keep the original font bytes in
// the native process and out of both the skin and the exported mix.
pub fn key_text(face: &ttf_parser::Face<'_>, text: &str) -> Option<RgbaImage> {
    let mut bitmap = Pixmap::new(80, 48)?;
    let scale = 2. * 19.2 / face.units_per_em() as f32;
    let mut advance = 0.;
    let mut paths = Vec::new();
    for ch in text.chars() {
        // Older Aller releases store their alternate figures in the private-use area.
        let glyph = if ch.is_ascii_digit() {
            face.glyph_index(char::from_u32(ch as u32 + 63500)?)
        } else {
            None
        }
        .or_else(|| face.glyph_index(ch))?;
        let mut outline = Outline(PathBuilder::new());
        face.outline_glyph(glyph, &mut outline)?;
        paths.push((outline.0.finish()?, advance));
        advance += face.glyph_hor_advance(glyph)? as f32 * scale;
    }
    for (path, x) in paths {
        let transform = Transform::from_row(scale, 0., 0., scale, 40. - advance / 2. + x, 38.);
        bitmap.fill_path(&path, &Paint::default(), FillRule::Winding, transform, None);
    }
    Some(RgbaImage::from_fn(80, 48, |x, y| {
        Rgba([
            255,
            255,
            255,
            bitmap.pixels()[(y * 80 + x) as usize].alpha(),
        ])
    }))
}

fn outlines(font: &str) -> Result<Vec<tiny_skia::Path>> {
    let db = database();
    let id = db
        .faces()
        .find(|f| f.id.to_string() == font)
        .context("Choose a font.")?
        .id;
    db.with_face_data(id, |bytes, index| {
        let face = ttf_parser::Face::parse(bytes, index).context("Invalid font data.")?;
        ('0'..='9')
            .map(|digit| {
                let glyph = face
                    .glyph_index(digit)
                    .context("This font does not include all ten digits.")?;
                let mut outline = Outline(PathBuilder::new());
                face.outline_glyph(glyph, &mut outline)
                    .context("Choose a font with vector digits.")?;
                outline.0.finish().context("The font has an empty digit.")
            })
            .collect()
    })
    .context("Font file is unavailable.")?
}

// Work at four times SD and resolve premultiplied samples directly to each output size.
const SS: u32 = 4;
fn resolve(src: &RgbaImage, scale: u32) -> RgbaImage {
    let step = SS / scale;
    RgbaImage::from_fn(src.width() / step, src.height() / step, |x, y| {
        let mut rgb = [0u32; 3];
        let mut a = 0;
        for v in y * step..(y + 1) * step {
            for u in x * step..(x + 1) * step {
                let p = src.get_pixel(u, v);
                a += p[3] as u32;
                for i in 0..3 {
                    rgb[i] += p[i] as u32 * p[3] as u32;
                }
            }
        }
        let mut result = Rgba([0, 0, 0, 0]);
        if a > 0 {
            let count = step * step;
            result[3] = ((a + count / 2) / count) as u8;
            for i in 0..3 {
                result[i] = ((rgb[i] + a / 2) / a) as u8;
            }
        }
        result
    })
}
fn style(mask: &GrayImage, s: &Settings, pad: u32) -> Result<RgbaImage> {
    let (w, h) = mask.dimensions();
    let mut output = RgbaImage::new(w, h);
    if let Some(sh) = &s.shadow {
        let [r, g, b] = pixels::rgb(&sh.color)?;
        let angle = (sh.angle as f32).to_radians();
        let d = (sh.distance * SS) as f32;
        let dx = (-d * angle.cos()).round() as i32;
        let dy = (d * angle.sin()).round() as i32;
        let spread = sh.spread as f32 / 100.;
        let mut blurred = mask.clone();
        if sh.blur > 0 {
            // Thresholding a soft mask expands the solid portion of the shadow.
            blurred = imageops::fast_blur(mask, (sh.blur * SS) as f32 * 0.5);
        }
        for (x, y, alpha) in blurred.enumerate_pixels() {
            let (x, y) = (x as i32 + dx, y as i32 + dy);
            if let Some(p) = output.get_pixel_mut_checked(x as u32, y as u32) {
                let opacity =
                    (alpha[0] as f32 / (1. - spread * 0.97)).min(255.) * sh.opacity as f32 / 100.;
                *p = Rgba([r, g, b, opacity.round() as u8]);
            }
        }
    }
    let from = pixels::rgb(&s.fill)?;
    let (to, angle, scale) = match &s.gradient {
        Some(g) => (
            pixels::rgb(&g.color)?,
            (g.angle as f32).to_radians(),
            g.scale as f32 / 100.,
        ),
        None => (from, 0., 1.),
    };
    let (sin, cos) = angle.sin_cos();
    let extent = ((w - 2 * pad) as f32 * cos.abs() + (h - 2 * pad) as f32 * sin.abs()) * scale;
    for (x, y, a) in mask.enumerate_pixels() {
        if a[0] == 0 {
            continue;
        }
        let dx = x as f32 + 0.5 - w as f32 / 2.;
        let dy = y as f32 + 0.5 - h as f32 / 2.;
        let t = (0.5 + (dx * cos - dy * sin) / extent).clamp(0., 1.);
        let mut color = Rgba([0, 0, 0, a[0]]);
        for i in 0..3 {
            color[i] = (from[i] as f32 * (1. - t) + to[i] as f32 * t).round() as u8;
        }
        output.get_pixel_mut(x, y).blend(&color);
    }
    Ok(output)
}

pub fn generate(files: &mut Files, prefix: &str, s: &Settings) -> Result<i32> {
    ensure!(
        (8..=100).contains(&s.size) && (-4..=20).contains(&s.gap),
        "Invalid digit size or spacing."
    );
    if let Some(g) = &s.gradient {
        ensure!((10..=300).contains(&g.scale), "Invalid gradient scale.")
    }
    let mut pad = 2;
    if let Some(sh) = &s.shadow {
        ensure!(
            sh.blur <= 24 && sh.distance <= 24 && sh.opacity <= 100 && sh.spread <= 100,
            "Invalid drop shadow settings."
        );
        pad += sh.distance + 2 * sh.blur;
    }
    let shapes = outlines(&s.font)?;
    let top = shapes
        .iter()
        .map(|p| p.bounds().top())
        .fold(f32::INFINITY, f32::min);
    let bottom = shapes
        .iter()
        .map(|p| p.bounds().bottom())
        .fold(f32::NEG_INFINITY, f32::max);
    let factor = s.size as f32 / (bottom - top);
    ensure!(factor.is_finite() && factor > 0., "Invalid glyph height.");
    let h = (s.size + 2 * pad) * SS;
    for (i, path) in shapes.iter().enumerate() {
        let b = path.bounds();
        let ink = (b.width() * factor).ceil() as u32;
        ensure!(
            (1..=220).contains(&ink) && ink as i32 + s.gap > 0,
            "Choose a wider font or increase digit spacing."
        );
        let w = (ink + 2 * pad) * SS;
        let mut pixmap = Pixmap::new(w, h).context("Cannot allocate digit image.")?;
        let scale = factor * SS as f32;
        let transform = Transform::from_row(
            scale,
            0.,
            0.,
            scale,
            w as f32 / 2. - (b.left() + b.right()) * 0.5 * scale,
            (pad * SS) as f32 - top * scale,
        );
        pixmap.fill_path(path, &Paint::default(), FillRule::Winding, transform, None);
        let mask = GrayImage::from_fn(w, h, |x, y| {
            Luma([pixmap.pixels()[(y * w + x) as usize].alpha()])
        });
        let art = style(&mask, s, pad * SS)?;
        for (scale, suffix) in [(1, ""), (2, "@2x")] {
            files.insert(
                format!("{prefix}-{i}{suffix}.png"),
                pixels::encode(&resolve(&art, scale), false)?.into(),
            );
        }
    }
    let overlap = 2 * pad as i32 - s.gap;
    let ini = skin::update(
        &skin::ini(files),
        "[Fonts]",
        &[
            ("HitCirclePrefix", prefix.into()),
            ("HitCircleOverlap", overlap.to_string()),
        ],
    );
    files.insert("skin.ini".into(), ini.into_bytes().into());
    Ok(overlap)
}
