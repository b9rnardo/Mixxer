use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Option<String> {
    // Never replace a developer's build directory with a downloaded app.
    if cfg!(debug_assertions) {
        return None;
    }
    #[cfg(target_os = "macos")]
    if !std::env::current_exe()
        .ok()?
        .parent()?
        .ends_with("Contents/MacOS")
    {
        return None;
    }
    let builder = app.updater_builder().timeout(Duration::from_secs(10));
    #[cfg(all(feature = "portable", windows, target_arch = "x86_64"))]
    let builder = builder.target("windows-x86_64-portable");
    let updater = builder.build().ok()?;
    let mut update = updater.check().await.ok()??;
    if !update
        .download_url
        .as_str()
        .starts_with("https://github.com/b9rnardo/Mixxer/releases/download/")
    {
        return None;
    }
    #[cfg(all(feature = "portable", windows, target_arch = "x86_64"))]
    if !update
        .download_url
        .path()
        .ends_with("/Mixxer-Windows-x64-portable.exe")
    {
        return None;
    }
    update.timeout = Some(Duration::from_secs(300));
    let version = update.version.clone();
    *app.state::<Pending>().0.lock().ok()? = Some(update);
    Some(version)
}

#[cfg(all(feature = "portable", windows, target_arch = "x86_64"))]
async fn apply(update: &Update) -> anyhow::Result<()> {
    use std::io::Write;
    // Tauri verifies the signature and version before returning any bytes.
    let bytes = update.download(|_, _| {}, || {}).await?;
    let mut staged = tempfile::NamedTempFile::new()?;
    staged.write_all(&bytes)?;
    staged.flush()?;
    self_replace::self_replace(staged.into_temp_path())?;
    Ok(())
}

#[cfg(not(all(feature = "portable", windows, target_arch = "x86_64")))]
async fn apply(update: &Update) -> anyhow::Result<()> {
    update.download_and_install(|_, _| {}, || {}).await?;
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, Pending>,
    version: String,
) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .unwrap()
        .take_if(|update| update.version == version)
        .ok_or("Update unavailable.")?;
    if apply(&update).await.is_err() {
        *pending.0.lock().unwrap() = Some(update);
        return Err("Update failed.".into());
    }
    app.restart()
}
