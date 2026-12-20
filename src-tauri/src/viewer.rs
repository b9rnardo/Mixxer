// Deliver individual layers from the assembled skin. Animation and tinting happen on the preview clock.
use crate::{
    config, pixels,
    skin::{self, Files},
    uri,
};
use anyhow::Result;
use serde::Serialize;
use std::collections::BTreeMap;
mod stable;
pub use stable::key_overlay;

#[derive(Clone, Serialize)]
pub struct Sprite {
    pub url: String,
    width: f32,
    height: f32,
}
#[derive(Serialize)]
pub struct Scene {
    pub sprites: BTreeMap<String, Sprite>,
    pub config: config::Fields,
}
const SONG_LAYERS: &[&str] = &[
    "songselect-top",
    "songselect-bottom",
    "menu-button-background",
    "selection-tab",
    "selection-mode",
    "selection-mods",
    "selection-random",
    "selection-options",
    "menu-back",
    "selection-ranked",
    "star",
    "mode-osu-small",
    "mode-osu",
    "ranking-s-small",
    "ranking-sh-small",
];

// Some full-width HUDs bake a flat dark panel behind the score. Only
// clear that panel in the preview, keeping the surrounding frame and tint.
fn clear_score_panel(img: &mut image::RgbaImage, scale: u32) -> bool {
    let (w, h) = img.dimensions();
    if !(1365 * scale..=1366 * scale).contains(&w) || h < 12 * scale {
        return false;
    }
    let panel = *img.get_pixel(w - 1, 0);
    let [r, g, b, a] = panel.0;
    if r.max(g).max(b) > 24 || a == 0 {
        return false;
    }
    let width = (0..w)
        .rev()
        .take_while(|&x| *img.get_pixel(x, 0) == panel)
        .count() as u32;
    let height = (0..h)
        .take_while(|&y| *img.get_pixel(w - 1, y) == panel)
        .count() as u32;
    if !(100 * scale..=480 * scale).contains(&width) || !(12 * scale..=96 * scale).contains(&height)
    {
        return false;
    }
    let left = w - width;
    // Reject textured corners. Allow a rounded edge and a narrow shadow.
    if !(0..height).all(|y| (left + 24 * scale..w).all(|x| *img.get_pixel(x, y) == panel)) {
        return false;
    }
    let matches = |p: &image::Rgba<u8>| p[3] > 0 && p[3] <= a && p.0[..3] == panel.0[..3];
    let mut start = left;
    while start > left - 10 * scale && matches(img.get_pixel(start - 1, 0)) {
        start -= 1;
    }
    let backdrop = *img.get_pixel(start - 1, 0);
    for x in start..w {
        for y in 0..(height + 10 * scale).min(h) {
            let pixel = img.get_pixel_mut(x, y);
            if !matches(pixel) || (y >= height && pixel[3] == a) {
                break;
            }
            *pixel = backdrop;
        }
    }
    true
}

fn layers(
    files: &Files,
    populate: impl FnOnce(&mut dyn FnMut(&str, &str) -> Result<()>) -> Result<()>,
) -> Result<Scene> {
    let mut budget = 128 * 1024 * 1024usize;
    let mut sprites = BTreeMap::new();
    let mut add = |key: &str, stem: &str| -> Result<()> {
        let stem = stem.replace('\\', "/").to_lowercase();
        for scale in [2, 1] {
            let hd = if scale == 2 { "@2x" } else { "" };
            if let Some(raw) = files.get(&format!("{stem}{hd}.png")) {
                let mut image = pixels::read(raw)?;
                let (w, h) = image.dimensions();
                budget = budget
                    .checked_sub((w as usize * h as usize * 4).max(raw.len()))
                    .ok_or_else(|| anyhow::anyhow!("Preview textures exceed 128 MB."))?;
                let url = if key == "scorebar-bg" && clear_score_panel(&mut image, scale) {
                    uri(&pixels::encode(&image, false)?)
                } else {
                    uri(raw)
                };
                sprites.insert(
                    key.to_string(),
                    Sprite {
                        url,
                        width: w as f32 / scale as f32,
                        height: h as f32 / scale as f32,
                    },
                );
                break;
            }
        }
        Ok(())
    };
    populate(&mut add)?;
    Ok(Scene {
        sprites,
        config: config::read(files),
    })
}

pub fn song_layers() -> impl Iterator<Item = String> {
    SONG_LAYERS
        .iter()
        .map(|s| s.to_string())
        .chain((0..120).map(|i| format!("menu-back-{i}")))
}

pub fn song_select(files: &Files) -> Result<Scene> {
    layers(files, |add| {
        for stem in song_layers() {
            add(&stem, &stem)?;
        }
        Ok(())
    })
}

pub fn scene(files: &Files, prefix: &str) -> Result<Scene> {
    let ini = skin::ini(files);
    layers(files, |add| {
        for key in ["cursor", "cursormiddle", "cursortrail"] {
            add(key, key)?
        }
        for key in [
            "approachcircle",
            "hitcircle",
            "hitcircleoverlay",
            "sliderstartcircle",
            "sliderstartcircleoverlay",
            "sliderendcircle",
            "sliderendcircleoverlay",
            "sliderscorepoint",
            "reversearrow",
            "sliderb-nd",
            "sliderb-spec",
            "scorebar-bg",
            "scorebar-ki",
            "scorebar-marker",
            "inputoverlay-background",
            "inputoverlay-key",
            "spinner-background",
            "spinner-circle",
            "spinner-approachcircle",
            "spinner-bottom",
            "spinner-top",
            "spinner-middle",
            "spinner-middle2",
            "spinner-glow",
            "spinner-clear",
        ] {
            add(key, key)?
        }
        for i in 0..10 {
            add(&format!("digit-{i}"), &format!("{prefix}-{i}"))?;
            let entry = format!("scoreentry-{i}");
            add(&entry, &entry)?;
        }
        for stem in [
            "sliderb",
            "sliderfollowcircle",
            "followpoint",
            "hit300",
            "scorebar-colour",
        ] {
            add(stem, stem)?;
            let sep = if stem == "sliderb" { "" } else { "-" };
            for i in 0..120 {
                let frame = format!("{stem}{sep}{i}");
                if !files.contains_key(&format!("{frame}.png"))
                    && !files.contains_key(&format!("{frame}@2x.png"))
                {
                    break;
                }
                add(&format!("{stem}:{i}"), &frame)?;
            }
        }
        for (name, field) in [("score", "ScorePrefix"), ("combo", "ComboPrefix")] {
            let stem = match skin::value(&ini, field) {
                Some(prefix) => prefix,
                None if name == "score" => "score".into(),
                None => continue,
            };
            for digit in [
                "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "x", "percent", "dot",
            ] {
                add(&format!("{name}-{digit}"), &format!("{stem}-{digit}"))?;
            }
        }
        Ok(())
    })
}
