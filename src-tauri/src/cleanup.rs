use crate::{
    config,
    skin::{self, Files},
};
use anyhow::{ensure, Result};
use serde::Serialize;
use std::{collections::BTreeSet, fs, path::Path, sync::LazyLock};

#[derive(Serialize)]
pub struct Extra {
    pub path: String,
    pub reason: &'static str,
    pub bytes: usize,
    pub review: bool,
}

// Keep the same root sprite list in the editor and in the export guard.
static SPRITES: LazyLock<regex::RegexSet> = LazyLock::new(|| {
    let rules: std::collections::BTreeMap<String, std::collections::BTreeMap<String, String>> =
        serde_json::from_str(include_str!("../../src/image-groups.json")).unwrap();
    regex::RegexSet::new(rules.values().flat_map(|table| table.values())).unwrap()
});

fn stem_of(value: &str) -> &str {
    let stem = match value.rsplit_once('.') {
        Some((stem, "png" | "jpg" | "jpeg" | "wav" | "mp3" | "ogg" | "flac" | "webp" | "gif")) => {
            stem
        }
        _ => value,
    };
    stem.strip_suffix("@2x").unwrap_or(stem)
}

fn references(text: &str) -> BTreeSet<String> {
    let mut paths = BTreeSet::new();
    for line in text.lines() {
        let line = line.split("//").next().unwrap().trim();
        if let Some((_, raw)) = line.split_once(':') {
            let path = raw
                .trim()
                .trim_matches('"')
                .replace('\\', "/")
                .to_lowercase();
            let path = path.trim_start_matches("./");
            if !path.is_empty() {
                paths.insert(stem_of(path).to_string());
                paths.insert(path.to_string());
            }
        }
    }
    let prefix = skin::value(text, "HitCirclePrefix").unwrap_or_else(|| "default".into());
    paths.insert(prefix.trim_matches('"').replace('\\', "/").to_lowercase());
    paths
}

fn referenced(refs: &BTreeSet<String>, stem: &str) -> bool {
    if refs.contains(stem) {
        return true;
    }
    // Check both animation conventions and the non-numeric font glyphs.
    let frame = stem.trim_end_matches(|c: char| c.is_ascii_digit());
    if frame.len() != stem.len()
        && (refs.contains(frame) || refs.contains(frame.trim_end_matches('-')))
    {
        return true;
    }
    stem.rsplit_once('-').is_some_and(|(prefix, suffix)| {
        matches!(suffix, "comma" | "dot" | "percent" | "x" | "pp") && refs.contains(prefix)
    })
}

pub fn candidates(files: &Files, changes: &config::Fields) -> Vec<Extra> {
    let mut refs = references(&skin::ini(files));
    for (key, value) in changes {
        if key.ends_with("Prefix") && !value.is_empty() {
            refs.insert(
                value
                    .trim()
                    .trim_matches('"')
                    .replace('\\', "/")
                    .to_lowercase(),
            );
        }
    }
    let mut out = Vec::new();
    for (path, data) in files {
        let name = path.rsplit('/').next().unwrap();
        let (raw, ext) = path.rsplit_once('.').unwrap_or((path.as_str(), ""));
        let stem = raw.strip_suffix("@2x").unwrap_or(raw);
        let label = stem.rsplit('/').next().unwrap();
        let image = matches!(ext, "png" | "jpeg" | "jpg");
        if path == "skin.ini"
            || refs.contains(path)
            || referenced(&refs, stem)
            || (image && !stem.contains('/') && SPRITES.is_match(stem))
            || [
                "license",
                "copyright",
                "credits",
                "readme",
                "licence",
                "attribution",
            ]
            .iter()
            .any(|p| name.contains(p))
        {
            continue;
        }
        let result = match ext {
            "psd" | "psb" | "ai" | "xcf" | "kra" | "clip" | "afdesign" | "afphoto" | "aseprite"
            | "blend" | "sketch" => ("design source", false),
            "zip" | "osk" | "rar" | "7z" | "tar" | "gz" => ("nested archive", false),
            "bak" | "tmp" | "log" | "old" | "orig" | "swp" => ("backup or temporary file", false),
            "ttf" | "otf" | "ttc" | "otc" | "woff" | "woff2" => ("font source", false),
            _ if matches!(name, "thumbs.db" | "desktop.ini" | "ehthumbs.db") => {
                ("system metadata", false)
            }
            "url" | "lnk" | "webloc" => ("shortcut", false),
            "txt" | "md" | "rtf" | "pdf" | "html" | "docx" => ("document", true),
            "png" | "jpg" | "jpeg" | "wav" | "mp3" | "ogg" | "flac" | "gif" | "webp" => {
                if path.contains('/') {
                    ("unreferenced subfolder", true)
                } else if label.ends_with(" copy")
                    || label.ends_with(" (1)")
                    || label.ends_with("-old")
                    || label.ends_with("-backup")
                    || label.starts_with("copy of ")
                    || ["unused", "extra", "alternate", "backup", "old-", "alt-"]
                        .iter()
                        .any(|key| label.starts_with(key))
                {
                    ("possible spare copy", true)
                } else if [
                    "preview",
                    "screenshot",
                    "thumbnail",
                    "banner",
                    "cover",
                    "sample",
                    "showcase",
                ]
                .iter()
                .any(|k| label.starts_with(k))
                {
                    ("possible preview", true)
                } else if image {
                    ("unrecognized image", true)
                } else {
                    continue;
                }
            }
            _ => continue,
        };
        out.push(Extra {
            path: path.clone(),
            reason: result.0,
            bytes: data.len(),
            review: result.1,
        })
    }
    out.sort_by_key(|e| e.review);
    out
}

// Never overwrite an existing folder or modify an imported file. Paths have
// already passed the archive checks, and the destination starts empty.
pub fn save_folder(files: &Files, path: &Path) -> Result<()> {
    ensure!(!path.exists(), "Choose a new folder name.");
    for name in files.keys() {
        ensure!(skin::safe(name), "Invalid output path.")
    }
    fs::create_dir(path)?;
    for (name, bytes) in files {
        let dest = path.join(name);
        fs::create_dir_all(dest.parent().unwrap())?;
        use std::io::Write;
        fs::File::create_new(dest)?.write_all(bytes)?;
    }
    Ok(())
}
