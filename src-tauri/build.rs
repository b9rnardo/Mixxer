fn main() {
    let skin = "preview-assets/legacy.zip";
    println!("cargo:rustc-check-cfg=cfg(legacy_preview)");
    println!("cargo:rerun-if-changed={skin}");
    if std::path::Path::new(skin).is_file() {
        println!("cargo:rustc-cfg=legacy_preview");
    }
    tauri_build::build()
}
