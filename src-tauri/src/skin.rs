use anyhow::{bail, ensure, Context, Result};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub type Files = BTreeMap<String, Arc<Vec<u8>>>;
pub struct Skin {
    pub files: Files,
    pub folder: Option<PathBuf>,
    originals: BTreeMap<String, PathBuf>,
    archive: Option<PathBuf>,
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
    pub origin: Option<&'static str>,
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
    pub fn new(files: Files, fallback: &str) -> Result<Self> {
        Self::indexed(files, fallback, BTreeMap::new())
    }
    fn indexed(
        mut files: Files,
        fallback: &str,
        mut originals: BTreeMap<String, PathBuf>,
    ) -> Result<Self> {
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
        // Folder images stay on disk. Only audio and empty files need content
        // checks during indexing, alongside the configuration.
        originals.retain(|path, _| {
            if files.contains_key(path) {
                return true;
            }
            if let Some(k) = key(path, &prefix) {
                if k.starts_with("sound/") {
                    return false;
                }
                items.entry(k).or_default().push(path.clone());
            }
            true
        });
        ensure!(
            items.values().any(|paths| !paths.is_empty())
                || (files.len() == 1
                    && originals.len() <= 1
                    && config
                        .lines()
                        .any(|line| line.trim().eq_ignore_ascii_case("[General]"))),
            "No supported skin images or sounds found."
        );
        Ok(Self {
            folder: None,
            originals,
            archive: None,
            colors: Mutex::default(),
            files,
            items,
            prefix,
            name,
            combo,
        })
    }
    pub fn read(&self, name: &str) -> Result<Arc<Vec<u8>>> {
        if let Some(bytes) = self.files.get(name) {
            return Ok(bytes.clone());
        }
        let path = self.originals.get(name).context("Missing file.")?;
        let root = self.folder.as_ref().context("Missing skin folder.")?;
        ensure!(
            path.canonicalize()?.starts_with(root) && path.is_file(),
            "Invalid skin file."
        );
        let mut bytes = Vec::new();
        File::open(path)?
            .take(FILE_LIMIT + 1)
            .read_to_end(&mut bytes)?;
        ensure!(
            bytes.len() as u64 <= FILE_LIMIT,
            "Skin file exceeds import limits."
        );
        Ok(bytes.into())
    }
    pub fn snapshot(&self) -> Result<Files> {
        if self.folder.is_none() {
            return Ok(self.files.clone());
        }
        let mut files = Files::new();
        let mut total = 0;
        for name in self.originals.keys() {
            let bytes = self
                .read(name)
                .with_context(|| format!("Cannot load {name}"))?;
            total += bytes.len() as u64;
            ensure!(total <= SKIN_LIMIT, "Skin exceeds import limits.");
            files.insert(name.clone(), bytes);
        }
        Ok(files)
    }
    pub fn export_original(&self, destination: &Path) -> Result<()> {
        let folder = self.folder.as_ref().context("Missing skin folder.")?;
        let name = folder
            .file_name()
            .context("Invalid folder name.")?
            .to_string_lossy();
        let mut output = destination.join(format!("{name}.osk"));
        let mut suffix = 2;
        while output.try_exists()? {
            output = destination.join(format!("{name} ({suffix}).osk"));
            suffix += 1;
        }
        save(&self.snapshot()?, &output)
    }
    pub fn original_paths(&self, key: &str) -> Result<Vec<&PathBuf>> {
        let names = self.items.get(key).context("Unknown element.")?;
        let paths = if let Some(path) = &self.archive {
            vec![path]
        } else {
            names
                .iter()
                .filter_map(|name| self.originals.get(name))
                .collect()
        };
        ensure!(
            !paths.is_empty() && paths.iter().all(|p| p.is_file()),
            "Source file not found."
        );
        Ok(paths)
    }
    pub fn has_prefix(&self, prefix: &str) -> bool {
        self.files
            .keys()
            .chain(self.originals.keys())
            .any(|k| k.starts_with(prefix))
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
                color = crate::recolor::dominant(&crate::pixels::read(&self.read(path)?)?);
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
            count: self.files.len().max(self.originals.len()),
            origin: if self.folder.is_some() {
                Some("folder")
            } else if self.archive.is_some() {
                Some("archive")
            } else if !self.originals.is_empty() {
                Some("files")
            } else {
                None
            },
        }
    }
}
const FILE_LIMIT: u64 = 96 * 1024 * 1024;
const SKIN_LIMIT: u64 = 512 * 1024 * 1024;
fn add_file(files: &mut Files, total: &mut u64, name: &str, reader: &mut dyn Read) -> Result<()> {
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
        .take((SKIN_LIMIT - *total).min(FILE_LIMIT) + 1)
        .read_to_end(&mut bytes)?;
    *total += bytes.len() as u64;
    ensure!(
        bytes.len() as u64 <= FILE_LIMIT && *total <= SKIN_LIMIT && files.len() < 15000,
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
    let mut originals = BTreeMap::new();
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
        originals.insert(normalize(name), path.to_path_buf());
    }
    let mut skin = Skin::new(files, "files")?;
    skin.originals = originals;
    Ok(skin)
}

fn folder(path: &Path) -> Result<Skin> {
    let root = path.canonicalize()?;
    let mut originals = BTreeMap::new();
    let mut files = Files::new();
    let mut total = 0;
    for entry in walkdir::WalkDir::new(&root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            e.depth() == 0 || (!name.starts_with('.') && !name.eq_ignore_ascii_case("__macosx"))
        })
    {
        let entry = entry?;
        if !entry.file_type().is_file() {
            continue;
        }
        let name = normalize(
            entry
                .path()
                .strip_prefix(&root)?
                .to_str()
                .context("Invalid file name.")?,
        );
        ensure!(safe(&name), "Unsafe path in skin.");
        let size = entry.metadata()?.len();
        if size == 0
            && (key(&name, "default").is_some()
                || name.ends_with(".webp")
                || name.ends_with(".gif"))
        {
            continue;
        }
        ensure!(
            size <= FILE_LIMIT && total + size <= SKIN_LIMIT && originals.len() < 15000,
            "Skin exceeds import limits."
        );
        ensure!(
            originals
                .insert(name.clone(), entry.path().to_owned())
                .is_none(),
            "Duplicate file names in skin."
        );
        if name == "skin.ini" || key(&name, "default").is_some_and(|k| k.starts_with("sound/")) {
            add_file(
                &mut files,
                &mut total,
                &name,
                &mut File::open(entry.path())?,
            )?;
        } else {
            total += size;
        }
    }
    let label = path.file_name().unwrap_or_default().to_string_lossy();
    let mut skin = Skin::indexed(files, &label, originals)?;
    skin.folder = Some(root);
    skin.files.retain(|k, _| k == "skin.ini");
    Ok(skin)
}

// Inspect only the immediate children. Sprite and font directories stay in their skin.
fn is_skin(path: &Path) -> Result<bool> {
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        let name = normalize(&entry.file_name().to_string_lossy());
        if !name.starts_with('.')
            && (name == "skin.ini" || key(&name, "default").is_some())
            && entry.file_type()?.is_file()
        {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn import(path: &Path) -> Result<(Vec<Skin>, Vec<String>)> {
    if !path.is_dir() {
        return Ok((vec![load(path)?], vec![]));
    }
    let collection = path
        .file_name()
        .is_some_and(|s| s.eq_ignore_ascii_case("skins"));
    if !collection && is_skin(path)? {
        return Ok((vec![folder(path)?], vec![]));
    }
    let mut children = Vec::new();
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        let name = entry.file_name();
        if entry.file_type()?.is_dir()
            && !name.to_string_lossy().starts_with('.')
            && !name.eq_ignore_ascii_case("__macosx")
        {
            children.push(entry.path());
        }
    }
    children.sort_by_cached_key(|p| p.to_string_lossy().to_lowercase());
    let mut skins = Vec::new();
    let mut skipped = Vec::new();
    for child in children {
        let name = child.file_name().unwrap().to_string_lossy().into_owned();
        match is_skin(&child).and_then(|valid| {
            if valid {
                folder(&child).map(Some)
            } else {
                Ok(None)
            }
        }) {
            Ok(Some(mut skin)) => {
                skin.name = name;
                skins.push(skin);
            }
            Ok(None) => (),
            Err(_) => skipped.push(name),
        }
    }
    ensure!(!skins.is_empty(), "No valid skin folders found.");
    Ok((skins, skipped))
}

pub fn load(path: &Path) -> Result<Skin> {
    if path.is_dir() {
        let mut skin = folder(path)?;
        skin.files = skin.snapshot()?;
        return Ok(skin);
    }
    let mut files = Files::new();
    let mut total = 0;
    {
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
    let mut skin = Skin::new(
        files,
        &path.file_stem().unwrap_or_default().to_string_lossy(),
    )?;
    skin.archive = Some(path.to_owned());
    Ok(skin)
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
