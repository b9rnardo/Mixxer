mod index;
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
    pub groups: BTreeMap<String, &'static str>,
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
fn is_sound(name: &str) -> bool {
    matches!(
        name.rsplit_once('.'),
        Some((_, "wav" | "ogg" | "flac" | "mp3"))
    )
}
pub fn key(path: &str, prefix: &str) -> Option<String> {
    let (stem, ext) = path.rsplit_once('.')?;
    if is_sound(path) {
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
// skin.ini can override the normal root-level filenames for fonts and mania.
fn configured_groups(
    files: &Files,
    items: &BTreeMap<String, Vec<String>>,
) -> BTreeMap<String, &'static str> {
    let mut groups = BTreeMap::new();
    let config = ini(files);
    let mut mania = false;
    for line in config.lines() {
        let line = line.split("//").next().unwrap().trim();
        if line.starts_with('[') {
            mania = line.eq_ignore_ascii_case("[mania]");
            continue;
        }
        let Some((field, raw)) = line.split_once(':') else {
            continue;
        };
        let field = field.trim().to_ascii_lowercase();
        let path = normalize(raw.trim().trim_matches('"'));
        let path = path.trim_start_matches("./");
        if path.is_empty() {
            continue;
        }
        if matches!(field.as_str(), "scoreprefix" | "comboprefix") {
            let group = if field == "scoreprefix" || path == "score" {
                "score"
            } else {
                "combo"
            };
            for glyph in [
                "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "x", "dot", "comma", "percent",
                "pp",
            ] {
                let key = format!("image/{path}-{glyph}");
                if items.contains_key(&key) {
                    if group == "score" {
                        groups.insert(key, group);
                    } else {
                        groups.entry(key).or_insert(group);
                    }
                }
            }
        } else if mania {
            let group = if field.starts_with("keyimage") {
                "mania keys"
            } else if field.starts_with("noteimage") {
                "mania notes"
            } else if field.starts_with("hit") {
                "mania results"
            } else if field.starts_with("stage")
                || field.starts_with("lighting")
                || field == "warningarrow"
            {
                "mania stage"
            } else {
                continue;
            };
            let stem = path.strip_suffix(".png").unwrap_or(path);
            let stem = stem.strip_suffix("@2x").unwrap_or(stem);
            let key = format!("image/{stem}");
            for (name, _) in items
                .range(key.clone()..)
                .take_while(|(name, _)| name.starts_with(&key))
            {
                if *name == key
                    || name[key.len()..]
                        .strip_prefix('-')
                        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
                {
                    groups.insert(name.clone(), group);
                }
            }
        }
    }
    groups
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
        originals: BTreeMap<String, PathBuf>,
    ) -> Result<Self> {
        let config = ini(&files);
        let prefix = normalize(
            value(&config, "HitCirclePrefix")
                .as_deref()
                .unwrap_or("default")
                .trim_matches('"'),
        );
        let prefix = prefix.trim_start_matches("./").to_string();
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
        // Index folder media by name. Empty audio containers are filtered on use.
        for path in originals.keys() {
            if let Some(k) = key(path, &prefix) {
                items.entry(k).or_default().push(path.clone());
            }
        }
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
            if (bytes.is_empty() && media(name)) || (is_sound(name) && crate::audio::empty(&bytes))
            {
                continue;
            }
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
            groups: configured_groups(&self.files, &self.items),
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

fn media(name: &str) -> bool {
    key(name, "default").is_some() || name.ends_with(".webp") || name.ends_with(".gif")
}

fn folder(path: &Path, cache: Option<&Path>, child: bool) -> Result<Option<Skin>> {
    let root = path.canonicalize()?;
    let cache_file = cache.map(|dir| index::Index::path(dir, &root));
    let cached = cache_file
        .as_ref()
        .and_then(|p| index::Index::restore(p, &root));
    let fresh = cached.is_none();
    let index = match cached {
        Some(index) => index,
        None => {
            if child && !is_skin(&root)? {
                return Ok(None);
            }
            index::Index::scan(&root)?
        }
    };
    let mut originals = BTreeMap::new();
    for relative in &index.files {
        ensure!(safe(relative), "Unsafe path in skin.");
        ensure!(
            originals
                .insert(relative.to_lowercase(), root.join(relative))
                .is_none(),
            "Duplicate file names in skin."
        );
    }
    let mut files = Files::new();
    if let Some(ini) = originals.get("skin.ini") {
        ensure!(
            ini.canonicalize()?.starts_with(&root) && ini.is_file(),
            "Invalid skin file."
        );
        let mut total = 0;
        add_file(&mut files, &mut total, "skin.ini", &mut File::open(ini)?)?;
    }
    let label = path.file_name().unwrap_or_default().to_string_lossy();
    let mut skin = Skin::indexed(files, &label, originals)?;
    if child {
        skin.name = label.into_owned();
    }
    skin.folder = Some(root);
    if fresh {
        if let Some(file) = cache_file {
            // A read-only profile must not prevent opening the original skin.
            let _ = index.save(&file);
        }
    }
    Ok(Some(skin))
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

pub fn collection(path: &Path) -> Result<Option<Vec<PathBuf>>> {
    if !path.is_dir() {
        return Ok(None);
    }
    let collection = path
        .file_name()
        .is_some_and(|s| s.eq_ignore_ascii_case("skins"));
    if !collection && is_skin(path)? {
        return Ok(None);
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
    Ok(Some(children))
}

pub fn import_folders(children: &[PathBuf], cache: Option<&Path>) -> (Vec<Skin>, Vec<String>) {
    // Work in bounded groups and collect in folder order, regardless of disk latency.
    let mut skins = Vec::new();
    let mut skipped = Vec::new();
    for group in children.chunks(4) {
        std::thread::scope(|scope| {
            let jobs: Vec<_> = group
                .iter()
                .map(|path| scope.spawn(move || folder(path, cache, true)))
                .collect();
            for (path, job) in group.iter().zip(jobs) {
                match job.join() {
                    Ok(Ok(Some(skin))) => skins.push(skin),
                    Ok(Ok(None)) => (),
                    _ => skipped.push(
                        path.file_name()
                            .unwrap_or_default()
                            .to_string_lossy()
                            .into_owned(),
                    ),
                }
            }
        });
    }
    (skins, skipped)
}

pub fn archive_files(reader: impl Read + std::io::Seek) -> Result<Files> {
    let mut files = Files::new();
    let mut total = 0;
    {
        let mut archive = ZipArchive::new(reader).context("Cannot read this .osk archive.")?;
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
    Ok(files)
}

pub fn open_one(path: &Path, cache: Option<&Path>) -> Result<Skin> {
    if path.is_dir() {
        return folder(path, cache, false)?.context("No skin found.");
    }
    ensure!(
        path.extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("osk")),
        "Choose an .osk or a skin folder."
    );
    let files = archive_files(File::open(path)?)?;
    let mut skin = Skin::new(
        files,
        &path.file_stem().unwrap_or_default().to_string_lossy(),
    )?;
    skin.archive = Some(path.to_owned());
    Ok(skin)
}
#[cfg(test)]
pub fn load(path: &Path) -> Result<Skin> {
    let mut skin = open_one(path, None)?;
    if skin.folder.is_some() {
        skin.files = skin.snapshot()?;
    }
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
