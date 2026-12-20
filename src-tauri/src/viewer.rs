// Deliver individual layers from the assembled skin. Animation and tinting happen on the preview clock.
use crate::{
    config, pixels,
    skin::{self, Files},
    uri,
};
use anyhow::Result;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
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
pub const SONG_LAYERS: &[&str] = &[
    "songselect-top",
    "songselect-bottom",
    "menu-button-background",
    "selection-tab",
    "selection-mode",
    "selection-mods",
    "selection-random",
    "selection-options",
    "menu-back-0",
    "menu-back",
    "selection-ranked",
    "star",
    "mode-osu-small",
    "mode-osu",
    "ranking-s-small",
    "ranking-sh-small",
];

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
                let (w, h) = pixels::read(raw)?.dimensions();
                budget = budget
                    .checked_sub((w as usize * h as usize * 4).max(raw.len()))
                    .ok_or_else(|| anyhow::anyhow!("Preview textures exceed 128 MB."))?;
                let url = uri(raw);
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

pub fn song_select(files: &Files) -> Result<Scene> {
    layers(files, |add| {
        for stem in SONG_LAYERS {
            add(stem, stem)?;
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
            "inputoverlay-background",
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
            let stem = skin::value(&ini, field).unwrap_or_else(|| "score".into());
            for digit in [
                "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "x", "percent", "dot",
            ] {
                add(&format!("{name}-{digit}"), &format!("{stem}-{digit}"))?;
            }
        }
        Ok(())
    })
}
