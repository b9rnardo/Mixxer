use anyhow::{bail, ensure, Context, Result};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs::File,
    io::{Read, Write},
    path::Path,
    sync::{Arc, Mutex},
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub type Files = BTreeMap<String, Arc<Vec<u8>>>;
pub struct Skin {
    pub files: Files,
    colors: Mutex<BTreeMap<String, Option<[u8; 3]>>>,
    pub items: BTreeMap<String, Vec<String>>,
    pub prefix: String,
    pub name: String,
    pub combo: [u8; 3],
}
#[derive(Serialize)]
pub struct Summary {
    pub id: usize,
    pub name: String,
    pub items: Vec<String>,
    pub combo: String,
    pub prefix: String,
    pub count: usize,
    pub config: crate::config::Fields,
}
pub fn ini(files: &Files) -> String {
    files
        .get("skin.ini")
        .map(|v| {
            String::from_utf8_lossy(v)
                .trim_start_matches('\u{feff}')
                .to_string()
        })
        .unwrap_or_default()
}
pub fn value(text: &str, field: &str) -> Option<String> {
    text.lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(k, _)| k.trim().eq_ignore_ascii_case(field))
        .map(|(_, v)| v.split("//").next().unwrap().trim().to_owned())
        .filter(|s| !s.is_empty())
}
pub fn color(text: &str, field: &str) -> Option<[u8; 3]> {
    value(text, field)?
        .split(',')
        .map(|s| s.trim().parse::<u8>())
        .collect::<Result<Vec<_>, _>>()
        .ok()?
        .try_into()
        .ok()
}
pub fn update(text: &str, section: &str, fields: &[(&str, String)]) -> String {
    let mut result = Vec::new();
    let mut added = false;
    let mut active = false;
    for line in text.lines() {
        if line.trim().starts_with('[') {
            active = line.trim().eq_ignore_ascii_case(section);
            if active && !added {
                result.push(line.to_string());
                added = true;
                for (k, v) in fields {
                    if !v.is_empty() {
                        result.push(format!("{k}: {v}"))
                    }
                }
                continue;
            }
        }
        if active
            && line
                .split_once(':')
                .is_some_and(|(k, _)| fields.iter().any(|(f, _)| k.trim().eq_ignore_ascii_case(f)))
        {
            continue;
        }
        result.push(line.to_string())
    }
    if !added {
        result.push(section.to_string());
        for (k, v) in fields {
            if !v.is_empty() {
                result.push(format!("{k}: {v}"))
            }
        }
    }
    result.join("\r\n") + "\r\n"
}
pub fn safe(path: &str) -> bool {
    !path.contains([':', '\0', '\\'])
        && path.split('/').all(|part| !matches!(part, "" | "." | ".."))
}
fn normalize(name: &str) -> String {
    name.replace('\\', "/").to_lowercase()
}
pub fn key(path: &str, prefix: &str) -> Option<String> {
    let (stem, ext) = path.rsplit_once('.')?;
    if matches!(ext, "ogg" | "mp3" | "wav" | "flac") {
        return Some(format!("sound/{stem}"));
    }
    if !matches!(ext, "png" | "jpg" | "jpeg") {
        return None;
    }
    let stem = stem.strip_suffix("@2x").unwrap_or(stem);
    if let Some(n) = stem
        .strip_prefix(&format!("{prefix}-"))
        .filter(|n| n.len() == 1 && n.as_bytes()[0].is_ascii_digit())
    {
        return Some(format!("digit/{n}"));
    }
    Some(format!("image/{stem}"))
}
impl Skin {
    pub fn blank() -> Result<Self> {
        let ini = b"[General]\r\nName: untitled\r\nVersion: latest\r\n";
        Self::new(
            Files::from([("skin.ini".into(), ini.to_vec().into())]),
            "untitled",
        )
    }
    pub fn new(mut files: Files, fallback: &str) -> Result<Self> {
        let config = ini(&files);
        let prefix =
            normalize(&value(&config, "HitCirclePrefix").unwrap_or_else(|| "default".into()));
        ensure!(safe(&prefix), "Invalid hitcircle prefix.");
        let name = value(&config, "Name").unwrap_or_else(|| fallback.into());
        let combo = color(&config, "Combo1").unwrap_or([255, 192, 0]);
        let mut items = BTreeMap::<String, Vec<String>>::new();
        // Ignore empty media in memory before editing, SD conversion or export.
        // Keep the key for a batch edit that still refers to an empty variant.
        files.retain(|path, data| {
            let Some(k) = key(path, &prefix) else {
                return !(data.is_empty() && (path.ends_with(".webp") || path.ends_with(".gif")));
            };
            let sound = k.starts_with("sound/");
            let variants = items.entry(k).or_default();
            if data.is_empty() || (sound && crate::audio::empty(data)) {
                return false;
            }
            variants.push(path.clone());
            true
        });
        ensure!(
            items.values().any(|paths| !paths.is_empty())
                || (files.len() == 1
                    && config
                        .lines()
                        .any(|line| line.trim().eq_ignore_ascii_case("[General]"))),
            "No supported skin images or sounds found."
        );
        Ok(Self {
            colors: Mutex::default(),
            files,
            items,
            prefix,
            name,
            combo,
        })
    }
    // Use one reference for the whole element, even when downsampling
    // changed which hue is most common in the SD copy.
    pub fn main_color(&self, key: &str) -> Result<Option<[u8; 3]>> {
        if let Some(color) = self.colors.lock().unwrap().get(key) {
            return Ok(*color);
        }
        let paths = self.items.get(key).context("Missing element.")?;
        let mut color = None;
        for hd in [true, false] {
            for path in paths.iter().filter(|p| p.contains("@2x.") == hd) {
                color = crate::recolor::dominant(&crate::pixels::read(&self.files[path])?);
                if color.is_some() {
                    break;
                }
            }
            if color.is_some() {
                break;
            }
        }
        self.colors.lock().unwrap().insert(key.to_owned(), color);
        Ok(color)
    }
    pub fn summary(&self, id: usize) -> Summary {
        let [r, g, b] = self.combo;
        Summary {
            id,
            config: crate::config::read(&self.files),
            name: self.name.clone(),
            items: self
                .items
                .iter()
                .filter(|(_, paths)| !paths.is_empty())
                .map(|(key, _)| key.clone())
                .collect(),
            prefix: self.prefix.clone(),
            combo: format!("#{r:02x}{g:02x}{b:02x}"),
            count: self.files.len(),
        }
    }
}
fn add_file(files: &mut Files, total: &mut u64, name: &str, reader: &mut dyn Read) -> Result<()> {
    let limit = 512 * 1024 * 1024;
    let name = normalize(name);
    ensure!(safe(&name), "Unsafe path in skin.");
    if name
        .split('/')
        .any(|p| p.starts_with('.') || p == "__macosx")
    {
        return Ok(());
    }
    let mut bytes = Vec::new();
    reader
        .take((limit - *total).min(96 * 1024 * 1024) + 1)
        .read_to_end(&mut bytes)?;
    *total += bytes.len() as u64;
    ensure!(
        bytes.len() <= 96 * 1024 * 1024 && *total <= limit && files.len() < 15000,
        "Skin exceeds import limits."
    );
    ensure!(
        files.insert(name, Arc::new(bytes)).is_none(),
        "Duplicate file names in skin."
    );
    Ok(())
}

pub fn load_elements(paths: &[String]) -> Result<Skin> {
    let mut files = Files::new();
    let mut total = 0;
    for path in paths {
        let path = Path::new(path);
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .context("Invalid file name.")?;
        ensure!(
            path.is_file() && key(&normalize(name), "default").is_some(),
            "Choose image or sound files."
        );
        add_file(&mut files, &mut total, name, &mut File::open(path)?)?;
    }
    Skin::new(files, "files")
}

pub fn load(path: &Path) -> Result<Skin> {
    let mut files = Files::new();
    let mut total = 0u64;
    if path.is_dir() {
        for entry in walkdir::WalkDir::new(path)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.'))
        {
            let entry = entry?;
            if entry.file_type().is_file() {
                add_file(
                    &mut files,
                    &mut total,
                    entry
                        .path()
                        .strip_prefix(path)?
                        .to_str()
                        .context("Invalid file name.")?,
                    &mut File::open(entry.path())?,
                )?
            }
        }
    } else {
        ensure!(
            path.extension()
                .is_some_and(|s| s.eq_ignore_ascii_case("osk")),
            "Choose an .osk or a skin folder."
        );
        let mut archive =
            ZipArchive::new(File::open(path)?).context("Cannot read this .osk archive.")?;
        ensure!(archive.len() <= 16000, "Too many archive entries.");
        for i in 0..archive.len() {
            let mut f = archive.by_index(i)?;
            if f.is_dir() {
                continue;
            }
            let name = f.name().to_owned();
            add_file(&mut files, &mut total, &name, &mut f)?
        }
    }
    if !files.contains_key("skin.ini") {
        let roots: Vec<_> = files
            .keys()
            .filter_map(|p| p.strip_suffix("/skin.ini"))
            .collect();
        if let [root] = roots.as_slice() {
            let start = format!("{root}/");
            if files.keys().all(|p| p.starts_with(&start)) {
                files = files
                    .into_iter()
                    .map(|(k, v)| (k[start.len()..].to_string(), v))
                    .collect()
            }
        }
    }
    Skin::new(
        files,
        &path.file_stem().unwrap_or_default().to_string_lossy(),
    )
}
pub fn save(files: &Files, path: &Path) -> Result<()> {
    ensure!(
        path.extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("osk")),
        "Use the .osk extension."
    );
    if path.exists() {
        bail!("Choose a new filename. Existing files are never overwritten.")
    }
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().context("Invalid destination.")?)?;
    let mut zip = ZipWriter::new(tmp.as_file_mut());
    for (name, data) in files {
        ensure!(safe(name), "Invalid output path.");
        zip.start_file(
            name,
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated),
        )?;
        zip.write_all(data)?;
    }
    zip.finish()?.sync_all()?;
    tmp.persist_noclobber(path)?;
    Ok(())
}
