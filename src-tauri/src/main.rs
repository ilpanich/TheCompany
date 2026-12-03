// Hides the console window on Windows release builds; a no-op on Linux, kept because Tauri templates carry it.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    thecompany_lib::run();
}
