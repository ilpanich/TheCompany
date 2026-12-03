fn main() {
    // An empty command list: no application command is generated, so none can be reached from a window by default.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[])),
    )
    .expect("failed to run tauri-build");
}
