// A disposable directory listing. Media and skin.ini always come from the source.
use super::{normalize, safe, FILE_LIMIT, SKIN_LIMIT};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    time::SystemTime,
};

#[derive(Serialize, Deserialize)]
pub(super) struct Index {
    root: PathBuf,
    directories: Vec<(String, SystemTime)>,
    pub files: Vec<String>,
}

impl Index {
    pub fn path(cache: &Path, root: &Path) -> PathBuf {
        let mut hash = DefaultHasher::new();
        root.hash(&mut hash);
        cache.join(format!("{:016x}.json", hash.finish()))
    }

    pub fn restore(path: &Path, root: &Path) -> Option<Self> {
        let file = fs::File::open(path).ok()?;
        if file.metadata().ok()?.len() > 16 * 1024 * 1024 {
            return None;
        }
        let index: Self = serde_json::from_reader(std::io::BufReader::new(file)).ok()?;
        if index.root != root
            || index.files.len() > 15000
            || !index.directories.first()?.0.is_empty()
        {
            return None;
        }
        if index.files.iter().any(|name| !safe(name)) {
            return None;
        }
        for (dir, modified) in &index.directories {
            if !dir.is_empty() && !safe(dir) {
                return None;
            }
            let meta = fs::symlink_metadata(root.join(dir)).ok()?;
            if !meta.is_dir() || meta.modified().ok()? != *modified {
                return None;
            }
        }
        Some(index)
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        let parent = path.parent().context("Invalid index path.")?;
        fs::create_dir_all(parent)?;
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        {
            let mut out = BufWriter::new(temp.as_file_mut());
            serde_json::to_writer(&mut out, self)?;
            out.flush()?;
        }
        temp.persist(path)?;
        Ok(())
    }

    pub fn scan(root: &Path) -> Result<Self> {
        let mut files = Vec::new();
        let mut directories = Vec::new();
        let mut total = 0;
        for entry in walkdir::WalkDir::new(root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                let name = e.file_name().to_string_lossy();
                e.depth() == 0 || (!name.starts_with('.') && !name.eq_ignore_ascii_case("__macosx"))
            })
        {
            let entry = entry?;
            let relative = entry
                .path()
                .strip_prefix(root)?
                .to_str()
                .context("Invalid file name.")?
                .replace('\\', "/");
            if entry.file_type().is_dir() {
                directories.push((relative, entry.metadata()?.modified()?));
                continue;
            }
            if !entry.file_type().is_file() {
                continue;
            }
            let size = entry.metadata()?.len();
            if size == 0 && super::media(&normalize(&relative)) {
                continue;
            }
            ensure!(
                size <= FILE_LIMIT && total + size <= SKIN_LIMIT && files.len() < 15000,
                "Skin exceeds import limits."
            );
            total += size;
            files.push(relative);
        }
        Ok(Self {
            root: root.to_owned(),
            directories,
            files,
        })
    }
}
