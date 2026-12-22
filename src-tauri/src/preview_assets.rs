// Preview fallbacks stay out of the mix. Explicitly loading the demos gives
// the editor a separate file map sharing only the immutable media bytes.
use crate::{
    skin::{self, Files},
    Plan, Skin,
};
use anyhow::{Context, Result};
use std::sync::{Arc, OnceLock};

type Archive = OnceLock<Result<Files, String>>;

// The optional demo is independent of the small offline gameplay pack.
// Keep their file maps separate so fallback assets never enter the library.
fn archive(cache: &'static Archive, bytes: &'static [u8]) -> Result<&'static Files> {
    cache
        .get_or_init(|| skin::archive_files(std::io::Cursor::new(bytes)).map_err(|e| e.to_string()))
        .as_ref()
        .map_err(|e| anyhow::anyhow!("Cannot load preview assets: {e}"))
}

fn gameplay_assets() -> Result<&'static Files> {
    static FILES: Archive = OnceLock::new();
    archive(&FILES, include_bytes!("../preview-defaults.zip"))
}

fn demo_assets() -> Result<&'static Files> {
    #[cfg(legacy_preview)]
    {
        static FILES: Archive = OnceLock::new();
        archive(&FILES, include_bytes!("../preview-assets/legacy.zip"))
    }
    #[cfg(not(legacy_preview))]
    {
        static EMPTY: Files = Files::new();
        Ok(&EMPTY)
    }
}

pub fn demo_skin() -> Result<Option<Skin>> {
    let files = demo_assets()?;
    if files.is_empty() {
        return Ok(None);
    }
    Skin::new(files.clone(), "osu! default").map(Some)
}

fn has(files: &Files, stem: &str) -> bool {
    files.contains_key(&format!("{stem}.png")) || files.contains_key(&format!("{stem}@2x.png"))
}

fn fill(files: &mut Files, defaults: &Files, name: &str, target: &str) {
    // A custom SD or deliberately transparent texture takes precedence over
    // the default HD version. Pick an entire animation from one source.
    if has(files, target) {
        return;
    }
    for suffix in ["@2x.png", ".png"] {
        if let Some(data) = defaults.get(&format!("{name}{suffix}")) {
            files.insert(format!("{target}{suffix}"), data.clone());
            return;
        }
    }
}

pub fn circles(files: &mut Files, prefix: &str) -> Result<()> {
    let defaults = demo_assets()?;
    for name in ["hitcircle", "hitcircleoverlay"] {
        fill(files, defaults, name, name);
    }
    for i in 0..10 {
        fill(
            files,
            defaults,
            &format!("default-{i}"),
            &format!("{prefix}-{i}"),
        );
    }
    Ok(())
}

pub const SCORE_GLYPHS: &[&str] = &[
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "dot", "percent", "x",
];

pub fn score_prefix(files: &Files) -> String {
    skin::value(&skin::ini(files), "ScorePrefix")
        .unwrap_or_else(|| "score".into())
        .trim_matches('"')
        .replace('\\', "/")
        .trim_start_matches("./")
        .to_lowercase()
}

pub fn score(files: &mut Files) -> Result<()> {
    let score_files = gameplay_assets()?;
    let score = score_prefix(files);
    for glyph in SCORE_GLYPHS {
        fill(
            files,
            score_files,
            &format!("score-{glyph}"),
            &format!("{score}-{glyph}"),
        );
    }
    Ok(())
}

pub fn gameplay(files: &mut Files, prefix: &str) -> Result<()> {
    score(files)?;
    let defaults = demo_assets()?;
    if defaults.is_empty() {
        return Ok(());
    }
    circles(files, prefix)?;
    // cursormiddle selects the continuous trail algorithm. Don't switch a
    // custom cursor to a different trail mode by filling that optional layer.
    if !has(files, "cursor") && !has(files, "cursortrail") {
        fill(files, defaults, "cursormiddle", "cursormiddle");
    }
    for name in [
        "cursor",
        "cursortrail",
        "approachcircle",
        "reversearrow",
        "sliderscorepoint",
        "scorebar-bg",
    ] {
        fill(files, defaults, name, name);
    }
    for name in [
        "sliderfollowcircle",
        "followpoint",
        "hit300",
        "scorebar-colour",
    ] {
        if !has(files, &format!("{name}-0")) {
            fill(files, defaults, name, name);
        }
    }
    if !has(files, "scorebar-ki") {
        fill(files, defaults, "scorebar-marker", "scorebar-marker");
    }
    if !has(files, "sliderb") && !has(files, "sliderb0") {
        for i in 0..10 {
            let name = format!("sliderb{i}");
            fill(files, defaults, &name, &name);
        }
        for name in ["sliderb-nd", "sliderb-spec"] {
            fill(files, defaults, name, name);
        }
    }
    let old_spinner = has(files, "spinner-circle") && !has(files, "spinner-bottom");
    if !old_spinner {
        for name in [
            "spinner-bottom",
            "spinner-top",
            "spinner-glow",
            "spinner-middle",
            "spinner-middle2",
        ] {
            fill(files, defaults, name, name);
        }
    }
    for name in ["spinner-approachcircle", "spinner-clear"] {
        fill(files, defaults, name, name);
    }
    Ok(())
}

pub fn sample(plan: &Plan, lib: &[Arc<Skin>], key: &str) -> Result<Vec<u8>> {
    let stem = key.strip_prefix("sound/").context("Expected a sound.")?;
    let edit = plan.edits.get(key);
    let source = edit.and_then(|e| e.source).unwrap_or(plan.base);
    if !edit.is_some_and(|e| e.removed)
        && lib
            .get(source)
            .context("Unknown source.")?
            .items
            .contains_key(key)
    {
        let item = plan.item(lib, key)?;
        if let Some(bytes) = item.values().next() {
            return if edit.is_some_and(|e| e.audio()) {
                Ok(bytes.as_ref().clone())
            } else {
                crate::audio::render(bytes, 0, 100)
            };
        }
    }
    // A removed sound stays out of the export. Gameplay uses the original
    // default WAV for that bank, without falling back to the base skin.
    Ok(gameplay_assets()?
        .get(&format!("{stem}.wav"))
        .map(|b| b.as_ref().clone())
        .unwrap_or_default())
}
