use crate::{
    pixels,
    skin::{self, Files},
};
use anyhow::{bail, ensure, Result};
use std::collections::BTreeMap;
pub type Fields = BTreeMap<String, String>;
const SWITCHES: &[&str] = &[
    "CursorRotate",
    "CursorExpand",
    "CursorCentre",
    "CursorTrailRotate",
    "SliderBallFlip",
    "AllowSliderBallTint",
    "ComboBurstRandom",
    "HitCircleOverlayAboveNumber",
    "SpinnerFadePlayfield",
    "SpinnerNoBlink",
    "SpinnerFrequencyModulate",
    "LayeredHitSounds",
];
const COLORS: &[&str] = &[
    "Combo1",
    "Combo2",
    "Combo3",
    "Combo4",
    "Combo5",
    "Combo6",
    "Combo7",
    "Combo8",
    "SliderBorder",
    "SliderTrackOverride",
    "SliderBall",
    "SongSelectActiveText",
    "SongSelectInactiveText",
    "SpinnerBackground",
    "InputOverlayText",
    "MenuGlow",
    "StarBreakAdditive",
];
const OVERLAPS: &[&str] = &["HitCircleOverlap", "ScoreOverlap", "ComboOverlap"];
const SECTIONS: &[(&str, &[&str])] = &[
    ("[General]", &["Author", "Version", "AnimationFramerate"]),
    ("[General]", SWITCHES),
    ("[Colours]", COLORS),
    ("[Fonts]", OVERLAPS),
    ("[Fonts]", &["ScorePrefix", "ComboPrefix"]),
];
pub fn read(files: &Files) -> Fields {
    let text = skin::ini(files);
    let mut fields = Fields::new();
    let mut section = "";
    for line in text.lines() {
        let line = line.split("//").next().unwrap().trim();
        if line.starts_with('[') {
            section = line;
            continue;
        }
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim();
        for (name, keys) in SECTIONS {
            if !section.eq_ignore_ascii_case(name) {
                continue;
            }
            if let Some(&k) = keys.iter().find(|k| k.eq_ignore_ascii_case(key)) {
                if k == "AnimationFramerate" && matches!(value.trim(), "" | "-1") {
                    continue;
                }
                let v = if COLORS.contains(&k) {
                    let Some([r, g, b]) = skin::color(line, k) else {
                        continue;
                    };
                    format!("#{r:02x}{g:02x}{b:02x}")
                } else {
                    value.trim().to_string()
                };
                fields.entry(k.into()).or_insert(v);
            }
        }
    }
    fields
}
pub fn apply(files: &mut Files, changes: &Fields) -> Result<()> {
    if changes.is_empty() {
        return Ok(());
    }
    let mut text = skin::ini(files);
    for (key, raw) in changes {
        let k = key.as_str();
        let Some((section, _)) = SECTIONS.iter().find(|(_, keys)| keys.contains(&k)) else {
            bail!("Unknown skin setting.")
        };
        ensure!(
            !raw.contains(['\0', '\r', '\n']) && raw.len() <= 1024,
            "Invalid value for {key}."
        );
        let mut value = raw.trim().to_owned();
        if k == "AnimationFramerate" {
            ensure!(
                value.parse::<u16>().is_ok_and(|n| (1..=1000).contains(&n)),
                "Invalid number for {key}."
            );
        }
        if !value.is_empty() {
            if COLORS.contains(&k) {
                let [r, g, b] = pixels::rgb(&value)?;
                value = format!("{r},{g},{b}");
            } else if SWITCHES.contains(&k) {
                ensure!(
                    matches!(value.as_str(), "0" | "1"),
                    "Invalid switch for {key}."
                );
            } else if OVERLAPS.contains(&k) {
                let n = value.parse::<i32>()?;
                ensure!((-2048..=2048).contains(&n), "Invalid number for {key}.");
            } else if k.ends_with("Prefix") {
                value = value.replace('\\', "/");
                ensure!(skin::safe(&value), "Invalid font prefix.");
            } else if k == "Version" {
                ensure!(
                    value == "latest"
                        || value.parse::<f32>().is_ok_and(|v| (1.0..=2.7).contains(&v)),
                    "Invalid skin version."
                );
            }
        }
        text = skin::update(&text, section, &[(k, value)]);
    }
    files.insert("skin.ini".into(), text.into_bytes().into());
    Ok(())
}
