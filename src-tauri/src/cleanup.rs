use crate::skin::{self, Files};
use anyhow::{ensure, Result};
use serde::Serialize;
use std::{collections::BTreeSet, fs, path::Path};

#[derive(Serialize)]
pub struct Extra {
    pub path: String,
    pub reason: &'static str,
    pub bytes: usize,
    pub review: bool,
}

pub fn candidates(files: &Files) -> Vec<Extra> {
    let ini = skin::ini(files).replace('\\', "/").to_lowercase();
    let mut references = BTreeSet::new();
    for line in ini.lines() {
        if let Some((_, raw)) = line.split_once(':') {
            let value = raw.split("//").next().unwrap().trim().trim_matches('"');
            if !value.is_empty() {
                references.insert(value);
            }
        }
    }
    let mut out = Vec::new();
    for (path, data) in files {
        let name = path.rsplit('/').next().unwrap();
        let (raw, ext) = path.rsplit_once('.').unwrap_or((path.as_str(), ""));
        let stem = raw.strip_suffix("@2x").unwrap_or(raw);
        let frame = stem
            .trim_end_matches(|c: char| c.is_ascii_digit())
            .trim_end_matches('-');
        let label = stem.rsplit('/').next().unwrap();
        if path == "skin.ini"
            || [path.as_str(), raw, stem, frame]
                .iter()
                .any(|p| references.contains(p))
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
