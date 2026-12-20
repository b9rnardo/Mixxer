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
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(10))
        .build()
        .ok()?;
    let mut update = updater.check().await.ok()??;
    if !update
        .download_url
        .as_str()
        .starts_with("https://github.com/b9rnardo/Mixxer/releases/download/")
    {
        return None;
    }
    update.timeout = Some(Duration::from_secs(300));
    let version = update.version.clone();
    *app.state::<Pending>().0.lock().ok()? = Some(update);
    Some(version)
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
    if update.download_and_install(|_, _| {}, || {}).await.is_err() {
        *pending.0.lock().unwrap() = Some(update);
        return Err("Update failed.".into());
    }
    app.restart()
}
