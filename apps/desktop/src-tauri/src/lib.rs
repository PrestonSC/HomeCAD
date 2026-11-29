/// Keep this crate thin (docs/architecture/overview.md §6): native file/dialog/menu plumbing only.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running HomeCAD");
}
