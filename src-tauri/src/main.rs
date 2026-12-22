#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod chart;
mod circles;
mod cleanup;
mod config;
mod defaults;
mod demo;
mod optimize;
mod pixels;
mod preview_assets;
mod recolor;
mod skin;
#[cfg(test)]
mod tests;
mod updates;
mod viewer;
use anyhow::{ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use skin::{Files, Skin, Summary};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::State;

#[derive(Default)]
struct Library(Mutex<Vec<Arc<Skin>>>);
type Reply<T> = Result<T, String>;
fn error(e: anyhow::Error) -> String {
    format!("{e:#}")
}
fn uri(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(bytes))
}
#[derive(Deserialize, Clone, Default)]
#[serde(default)]
struct Edit {
    removed: bool,
    source: Option<usize>,
    pitch: Option<i32>,
    speed: Option<u32>,
    target: Option<String>,
    saturation: Option<i32>,
    light: Option<i32>,
}
impl Edit {
    fn audio(&self) -> bool {
        self.pitch.unwrap_or(0) != 0 || self.speed.unwrap_or(100) != 100
    }
}
#[derive(Deserialize, Clone)]
struct Plan {
    base: usize,
    edits: BTreeMap<String, Edit>,
    recipe: circles::Recipe,
    defaults: Option<defaults::Settings>,
    #[serde(default)]
    excluded: Vec<String>,
    #[serde(default)]
    ini: config::Fields,
    #[serde(default)]
    extras: optimize::Options,
}
impl Plan {
    fn base<'a>(&self, lib: &'a [Arc<Skin>]) -> Result<&'a Skin> {
        Ok(lib.get(self.base).context("Choose a base skin.")?)
    }
    fn item(&self, lib: &[Arc<Skin>], key: &str) -> Result<Files> {
        let base = self.base(lib)?;
        let e = self.edits.get(key).cloned().unwrap_or_default();
        ensure!(!e.removed, "Element omitted from mix.");
        let source = lib
            .get(e.source.unwrap_or(self.base))
            .context("Unknown source.")?;
        let paths = source
            .items
            .get(key)
            .context("Element missing from source.")?;
        let target = e.target.as_deref().map(pixels::rgb).transpose()?;
        let reference = if target.is_some() && !key.starts_with("sound/") {
            source.main_color(key)?
        } else {
            None
        };
        let adjustment = recolor::Adjustment::new(
            reference,
            target,
            e.saturation.unwrap_or(0),
            e.light.unwrap_or(0),
        );
        let mut result = Files::new();
        for p in paths {
            let mut name = if key.starts_with("digit/") {
                format!("{}{}", base.prefix, &p[source.prefix.len()..])
            } else {
                p.clone()
            };
            let mut data = source.read(p)?;
            if key.starts_with("sound/") {
                if audio::empty(&data) {
                    continue;
                }
                if e.audio() {
                    let Some(clip) =
                        audio::render_clip(&data, e.pitch.unwrap_or(0), e.speed.unwrap_or(100))?
                    else {
                        continue;
                    };
                    data = clip.into();
                    name = format!("{}.wav", name.rsplit_once('.').unwrap().0);
                    result.insert(name, data);
                    break;
                }
            } else if adjustment.active() {
                let mut img = pixels::read(&data)?;
                adjustment.apply(&mut img);
                data = pixels::encode(&img, !name.ends_with(".png"))?.into()
            }
            result.insert(name, data);
        }
        Ok(result)
    }
    // Only read layers used by this screen, even for very large folder skins.
    fn menu_files(
        &self,
        lib: &[Arc<Skin>],
        layers: impl FnOnce(&Files) -> Vec<String>,
    ) -> Result<Files> {
        let base = self.base(lib)?;
        let mut files = Files::new();
        if let Some(ini) = base.files.get("skin.ini") {
            files.insert("skin.ini".into(), ini.clone());
        }
        config::apply(&mut files, &self.ini)?;
        for stem in layers(&files) {
            let key = skin::key(&format!("{stem}.png"), &base.prefix).context("Invalid layer.")?;
            let edit = self.edits.get(&key);
            if edit.is_some_and(|e| e.removed)
                || (!base.items.contains_key(&key) && edit.and_then(|e| e.source).is_none())
            {
                continue;
            }
            files.extend(self.item(lib, &key)?);
        }
        for path in &self.excluded {
            files.remove(path);
        }
        Ok(files)
    }
    fn song_select(&self, lib: &[Arc<Skin>]) -> Result<viewer::Scene> {
        viewer::song_select(&self.menu_files(lib, |_| viewer::song_layers().collect())?)
    }
    fn results(&self, lib: &[Arc<Skin>]) -> Result<viewer::Scene> {
        let mut files = self.menu_files(lib, viewer::result_layers)?;
        preview_assets::score(&mut files)?;
        viewer::results(&files)
    }
    fn preview_scene(mut self, lib: &[Arc<Skin>]) -> Result<viewer::Scene> {
        self.edits.retain(|key, _| !key.starts_with("sound/"));
        let mut files = self.assemble(lib, false)?;
        let base = self.base(lib)?;
        let prefix = self.digit_prefix(base);
        preview_assets::gameplay(&mut files, &prefix)?;
        let mut scene = viewer::scene(&files, &prefix)?;
        viewer::key_overlay(
            &mut scene,
            std::iter::once(base).chain(lib.iter().map(Arc::as_ref)),
        );
        Ok(scene)
    }
    fn circle_sample(&self, lib: &[Arc<Skin>]) -> Result<image::RgbaImage> {
        let base = self.base(lib)?;
        let mut files = Files::new();
        if let Some(ini) = base.files.get("skin.ini") {
            files.insert("skin.ini".into(), ini.clone());
        }
        for key in ["image/hitcircle", "image/hitcircleoverlay", "digit/1"] {
            let edit = self.edits.get(key);
            if edit.is_some_and(|e| e.removed) || (key == "digit/1" && self.defaults.is_some()) {
                continue;
            }
            if edit.and_then(|e| e.source).is_some() || base.items.contains_key(key) {
                files.extend(self.item(lib, key)?);
            }
        }
        config::apply(&mut files, &self.ini)?;
        let prefix = self.digit_prefix(base);
        if let Some(settings) = &self.defaults {
            defaults::generate(&mut files, &prefix, settings)?;
        }
        circles::sample(&files, &prefix, pixels::rgb(&self.recipe.combo)?)
    }
    fn digit_prefix(&self, base: &Skin) -> String {
        if self.defaults.is_some() {
            let config = skin::ini(&base.files);
            if ["ScorePrefix", "ComboPrefix"].iter().any(|key| {
                skin::value(&config, key)
                    .unwrap_or_else(|| "score".into())
                    .replace('\\', "/")
                    .to_lowercase()
                    == base.prefix
            }) {
                let mut n = 1;
                loop {
                    let prefix = format!("mixxer/digits{n}");
                    if !base.has_prefix(&prefix) {
                        return prefix;
                    }
                    n += 1;
                }
            }
        }
        base.prefix.clone()
    }
    fn assemble(&self, lib: &[Arc<Skin>], preview: bool) -> Result<Files> {
        let base = self.base(lib)?;
        let mut files = base.snapshot()?;
        let allowed = if self.excluded.is_empty() {
            Default::default()
        } else {
            cleanup::candidates(&files, &self.ini)
                .into_iter()
                .map(|e| e.path)
                .collect::<std::collections::BTreeSet<_>>()
        };
        for key in self.edits.keys() {
            if self.defaults.is_some() && key.starts_with("digit/") {
                continue;
            }
            if preview
                && !(key.starts_with("digit/")
                    || key.starts_with("image/hitcircle")
                    || key.starts_with("image/sliderstartcircle")
                    || key.starts_with("image/sliderendcircle"))
            {
                continue;
            }
            let edit = &self.edits[key];
            let replacement = if edit.removed {
                Files::new()
            } else {
                let item = self
                    .item(lib, key)
                    .with_context(|| format!("Cannot process {key}"))?;
                if !key.starts_with("sound/")
                    && item.is_empty()
                    && edit.source.is_some_and(|id| id != self.base)
                {
                    continue;
                }
                item
            };
            if let Some(paths) = base.items.get(key) {
                for p in paths {
                    files.remove(p);
                }
            }
            files.extend(replacement);
        }
        for path in &self.excluded {
            ensure!(allowed.contains(path), "This file is protected: {path}");
            files.remove(path);
        }
        config::apply(&mut files, &self.ini)?;
        let prefix = self.digit_prefix(base);
        if let Some(settings) = &self.defaults {
            defaults::generate(&mut files, &prefix, settings)?;
        }
        circles::convert(&mut files, &prefix, &self.recipe)?;
        Ok(files)
    }
    fn output(&self, lib: &[Arc<Skin>], name: &str) -> Result<Files> {
        Ok(self.prepare(lib, name)?.0)
    }
    fn prepare(&self, lib: &[Arc<Skin>], name: &str) -> Result<(Files, optimize::Report)> {
        ensure!(
            !name.trim().is_empty() && !name.contains(['\n', '\r', '\0']),
            "Enter a skin name."
        );
        let mut files = self.assemble(lib, false)?;
        let config = skin::update(
            &skin::ini(&files),
            "[General]",
            &[("Name", name.trim().to_owned())],
        );
        files.insert("skin.ini".into(), config.into_bytes().into());
        let report = self.extras.apply(&mut files, &self.excluded)?;
        Ok((files, report))
    }
    fn export(&self, lib: &[Arc<Skin>], name: &str, path: &Path) -> Result<usize> {
        let files = self.output(lib, name)?;
        skin::save(&files, path)?;
        Ok(files.len())
    }
}
fn store_skin(lib: &Library, skin: Skin) -> Summary {
    let mut list = lib.0.lock().unwrap();
    let info = skin.summary(list.len());
    list.push(Arc::new(skin));
    info
}
async fn work<T: Send + 'static>(job: impl FnOnce() -> Result<T> + Send + 'static) -> Reply<T> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|_| "Processing failed.".to_string())?
        .map_err(error)
}
#[tauri::command]
fn new_skin(lib: State<'_, Library>) -> Reply<Summary> {
    Ok(store_skin(&lib, Skin::blank().map_err(error)?))
}
#[tauri::command]
async fn import_elements(lib: State<'_, Library>, paths: Vec<String>) -> Reply<Summary> {
    let skin = work(move || skin::load_elements(&paths)).await?;
    Ok(store_skin(&lib, skin))
}
#[derive(Default, serde::Serialize)]
struct Imported {
    skins: Vec<Summary>,
    skipped: Vec<String>,
    children: Option<Vec<PathBuf>>,
    duplicates: usize,
}

fn store_import(lib: &Library, skins: Vec<Skin>, skipped: Vec<String>) -> Imported {
    let mut list = lib.0.lock().unwrap();
    let mut batch = Imported {
        skipped,
        ..Default::default()
    };
    for skin in skins {
        if skin.folder.is_some() && list.iter().any(|s| s.folder == skin.folder) {
            batch.duplicates += 1;
            continue;
        }
        batch.skins.push(skin.summary(list.len()));
        list.push(Arc::new(skin));
    }
    batch
}

fn index_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    #[cfg(all(feature = "portable", windows, target_arch = "x86_64"))]
    let profile = {
        let _ = app;
        std::env::current_exe().ok()?.with_file_name("mixxer-data")
    };
    #[cfg(not(all(feature = "portable", windows, target_arch = "x86_64")))]
    let profile = tauri::Manager::path(app).app_cache_dir().ok()?;
    Some(profile.join("skin-index-v1"))
}

#[tauri::command]
async fn import_skin(
    app: tauri::AppHandle,
    lib: State<'_, Library>,
    path: PathBuf,
) -> Reply<Imported> {
    let cache = index_dir(&app);
    let (skins, children) = work(move || {
        if let Some(children) = skin::collection(&path)? {
            return Ok((Vec::new(), Some(children)));
        }
        Ok((vec![skin::open_one(&path, cache.as_deref())?], None))
    })
    .await?;
    Ok(Imported {
        children,
        ..store_import(&lib, skins, Vec::new())
    })
}

#[tauri::command]
async fn import_folders(
    app: tauri::AppHandle,
    lib: State<'_, Library>,
    paths: Vec<PathBuf>,
) -> Reply<Imported> {
    let cache = index_dir(&app);
    let (skins, skipped) = work(move || Ok(skin::import_folders(&paths, cache.as_deref()))).await?;
    Ok(store_import(&lib, skins, skipped))
}

#[tauri::command]
async fn reveal_element(lib: State<'_, Library>, source: usize, key: String) -> Reply<()> {
    let skin = lib
        .0
        .lock()
        .unwrap()
        .get(source)
        .cloned()
        .ok_or("Unknown skin.")?;
    work(move || {
        tauri_plugin_opener::reveal_items_in_dir(skin.original_paths(&key)?)
            .context("Cannot show source file.")?;
        Ok(())
    })
    .await
}
#[tauri::command]
async fn export_originals(lib: State<'_, Library>, path: String) -> Reply<Vec<String>> {
    let skins = lib.0.lock().unwrap().clone();
    work(move || {
        let destination = Path::new(&path);
        ensure!(destination.is_dir(), "Choose a destination folder.");
        let mut failures = Vec::new();
        for skin in skins.iter().filter(|s| s.folder.is_some()) {
            if let Err(e) = skin.export_original(destination) {
                failures.push(format!("{} · {e}", skin.name));
            }
        }
        Ok(failures)
    })
    .await
}
#[tauri::command]
async fn demos(lib: State<'_, Library>) -> Reply<Vec<Summary>> {
    let skins = work(demo::library).await?;
    Ok(store_import(&lib, skins, vec![]).skins)
}
#[tauri::command]
async fn clear(app: tauri::AppHandle, lib: State<'_, Library>) -> Reply<()> {
    lib.0.lock().unwrap().clear();
    work(move || {
        if let Some(dir) = index_dir(&app) {
            let _ = std::fs::remove_dir_all(dir);
        }
        Ok(())
    })
    .await
}
#[tauri::command]
async fn main_color(lib: State<'_, Library>, source: usize, key: String) -> Reply<Option<String>> {
    let skin = lib
        .0
        .lock()
        .unwrap()
        .get(source)
        .cloned()
        .ok_or("Unknown source.")?;
    work(move || {
        ensure!(!key.starts_with("sound/"), "Choose an image.");
        Ok(skin
            .main_color(&key)?
            .map(|[r, g, b]| format!("#{r:02x}{g:02x}{b:02x}")))
    })
    .await
}
#[tauri::command]
async fn preview(
    lib: State<'_, Library>,
    plan: Plan,
    key: String,
    thumb: bool,
    composite: Option<bool>,
    gameplay: Option<bool>,
) -> Reply<tauri::ipc::Response> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || {
        if gameplay == Some(true) {
            return Ok(tauri::ipc::Response::new(preview_assets::sample(
                &plan, &lib, &key,
            )?));
        }
        if composite == Some(true) && key == "image/hitcircle" {
            let mut sample = plan.circle_sample(&lib)?;
            if thumb {
                sample = image::DynamicImage::ImageRgba8(sample)
                    .thumbnail(96, 96)
                    .into_rgba8();
            }
            return Ok(tauri::ipc::Response::new(pixels::encode(&sample, false)?));
        }
        let item = plan.item(&lib, &key)?;
        let audio = key.starts_with("sound/");
        let data = if audio {
            item.values().next()
        } else {
            item.iter()
                .find(|(p, _)| p.contains("@2x."))
                .map(|(_, v)| v)
                .or_else(|| item.values().next())
        }
        .context("Missing element.")?;
        let bytes = if audio {
            if plan.edits.get(&key).is_some_and(Edit::audio) {
                data.as_ref().clone()
            } else {
                audio::render(data, 0, 100)?
            }
        } else {
            let mut img = pixels::read(data)?;
            let limit = if thumb { 96 } else { 1200 };
            if img.width().max(img.height()) > limit {
                img = image::DynamicImage::ImageRgba8(img)
                    .thumbnail(limit, limit)
                    .into_rgba8()
            }
            pixels::encode(&img, false)?
        };
        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
}
#[tauri::command]
async fn proof(lib: State<'_, Library>, plan: Plan) -> Reply<circles::Proof> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || {
        let mut files = plan.assemble(&lib, true)?;
        let prefix = plan.digit_prefix(plan.base(&lib)?);
        preview_assets::circles(&mut files, &prefix)?;
        circles::proof(&files, &prefix, &plan.recipe)
    })
    .await
}
#[tauri::command]
async fn export_skin(
    lib: State<'_, Library>,
    plan: Plan,
    path: String,
    name: String,
) -> Reply<usize> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || plan.export(&lib, &name, Path::new(&path))).await
}
#[tauri::command]
async fn list_fonts() -> Reply<Vec<defaults::Font>> {
    work(|| Ok(defaults::fonts())).await
}
#[tauri::command]
async fn load_font(path: String) -> Reply<Vec<defaults::Font>> {
    work(move || defaults::add_font(Path::new(&path))).await
}
#[tauri::command]
async fn extras(
    lib: State<'_, Library>,
    base: usize,
    ini: config::Fields,
) -> Reply<Vec<cleanup::Extra>> {
    let skin = lib
        .0
        .lock()
        .unwrap()
        .get(base)
        .cloned()
        .ok_or("Choose a skin.")?;
    work(move || Ok(cleanup::candidates(&skin.snapshot()?, &ini))).await
}
#[tauri::command]
async fn export_folder(
    lib: State<'_, Library>,
    plan: Plan,
    path: String,
    name: String,
) -> Reply<usize> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || {
        let files = plan.output(&lib, &name)?;
        cleanup::save_folder(&files, Path::new(&path))?;
        Ok(files.len())
    })
    .await
}

#[derive(serde::Serialize)]
struct Sample {
    digits: Vec<Option<String>>,
    circles: Vec<String>,
    overlap: i32,
    prefix: String,
}
#[tauri::command]
async fn digit_sample(lib: State<'_, Library>, mut plan: Plan) -> Reply<Sample> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || {
        let base = plan.base(&lib)?;
        let prefix = plan.digit_prefix(base);
        plan.recipe.mode = "original".into();

        let mut files = plan.assemble(&lib, true)?;
        let digits = (0..10)
            .map(|i| {
                files
                    .get(&format!("{prefix}-{i}@2x.png"))
                    .or_else(|| files.get(&format!("{prefix}-{i}.png")))
                    .map(|d| uri(d))
            })
            .collect();
        preview_assets::circles(&mut files, &prefix)?;
        let proof = circles::proof(&files, &prefix, &plan.recipe)?;
        Ok(Sample {
            digits,
            circles: proof.circles,
            overlap: proof.overlap,
            prefix,
        })
    })
    .await
}
#[tauri::command]
async fn measure(lib: State<'_, Library>, plan: Plan, name: String) -> Reply<optimize::Report> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || Ok(plan.prepare(&lib, &name)?.1)).await
}
#[tauri::command]
async fn scene(lib: State<'_, Library>, plan: Plan) -> Reply<viewer::Scene> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || plan.preview_scene(&lib)).await
}
#[tauri::command]
async fn song_select(lib: State<'_, Library>, plan: Plan) -> Reply<viewer::Scene> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || plan.song_select(&lib)).await
}
#[tauri::command]
async fn results(lib: State<'_, Library>, plan: Plan) -> Reply<viewer::Scene> {
    let lib = lib.0.lock().unwrap().clone();
    work(move || plan.results(&lib)).await
}
#[tauri::command]
async fn beatmap(id: u32) -> Reply<chart::Chart> {
    work(move || chart::read(id)).await
}
fn main() {
    let context = tauri::generate_context!();
    let builder = tauri::Builder::default();
    #[cfg(all(feature = "portable", windows, target_arch = "x86_64"))]
    let (builder, context) = {
        let mut context = context;
        // Create the same main window with a profile relative to the executable.
        context.config_mut().app.windows[0].create = false;
        let builder = builder.setup(|app| {
            let exe = std::env::current_exe()?;
            let profile = exe.with_file_name("mixxer-data");
            tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
                .data_directory(profile)
                .build()?;
            Ok(())
        });
        (builder, context)
    };
    builder
        .manage(Library::default())
        .manage(updates::Pending::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            updates::check_update,
            updates::install_update,
            new_skin,
            import_elements,
            import_skin,
            import_folders,
            reveal_element,
            export_originals,
            demos,
            clear,
            main_color,
            preview,
            proof,
            export_skin,
            list_fonts,
            load_font,
            extras,
            export_folder,
            scene,
            song_select,
            results,
            beatmap,
            measure,
            digit_sample
        ])
        .run(context)
        .expect("Unable to start Mixxer");
}
