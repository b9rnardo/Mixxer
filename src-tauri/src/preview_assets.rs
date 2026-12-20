// Preview fallbacks stay out of the mix. Explicitly loading the demos gives
// the editor a separate file map sharing only the immutable media bytes.
use crate::{
    skin::{self, Files},
    Plan, Skin,
};
use anyhow::{Context, Result};
use std::sync::Arc;

fn assets() -> Result<&'static Files> {
    static FILES: std::sync::OnceLock<Result<Files, String>> = std::sync::OnceLock::new();
    let data = FILES.get_or_init(|| {
        #[cfg(legacy_preview)]
        {
            skin::archive_files(std::io::Cursor::new(include_bytes!(
                "../preview-assets/legacy.zip"
            )))
            .map_err(|e| e.to_string())
        }
        #[cfg(not(legacy_preview))]
        {
            Ok(Files::new())
        }
    });
    data.as_ref()
        .map_err(|e| anyhow::anyhow!("Cannot load preview assets: {e}"))
}

pub fn demo_skin() -> Result<Option<Skin>> {
    let files = assets()?;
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
    let defaults = assets()?;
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

pub fn gameplay(files: &mut Files, prefix: &str) -> Result<()> {
    let defaults = assets()?;
    if defaults.is_empty() {
        return Ok(());
    }
    circles(files, prefix)?;
    let ini = skin::ini(files);
    let score = skin::value(&ini, "ScorePrefix")
        .unwrap_or_else(|| "score".into())
        .replace('\\', "/")
        .to_lowercase();
    for glyph in [
        "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "dot", "percent", "x",
    ] {
        fill(
            files,
            defaults,
            &format!("score-{glyph}"),
            &format!("{score}-{glyph}"),
        );
    }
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
    if !edit.is_some_and(|e| e.removed)
        && (edit.and_then(|e| e.source).is_some() || plan.base(lib)?.items.contains_key(key))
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
    // Supplied samples are WAVs decoded by Web Audio. An unavailable optional
    // sample is silent, while a corrupt non-empty mix still reports its error.
    Ok(assets()?
        .get(&format!("{stem}.wav"))
        .map(|b| b.as_ref().clone())
        .unwrap_or_default())
}
