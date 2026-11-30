use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::FsExt;

// Keep this crate thin (docs/architecture/overview.md §6): native file/dialog/menu plumbing only.

// ───────────────────────────── crash-safe saves ─────────────────────────────

fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut s = path.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

#[cfg(unix)]
fn sync_parent_dir(path: &Path) {
    if let Some(dir) = path.parent() {
        if let Ok(d) = fs::File::open(dir) {
            let _ = d.sync_all(); // best effort: makes the rename itself durable
        }
    }
}
#[cfg(not(unix))]
fn sync_parent_dir(_path: &Path) {}

/// Writes `data` to `path` so that a crash or power loss leaves either the old file or the new one, never half of each:
/// write a temp file next to it, fsync it, optionally copy the current file to `<path>.bak`, then atomically rename
/// the temp file over `path`. The `.bak` is a copy (not a rename) so `path` exists at every moment.
pub fn atomic_write(path: &Path, data: &[u8], backup: bool) -> std::io::Result<()> {
    let tmp = sibling(path, ".tmp");
    let result = (|| {
        {
            let mut f = fs::File::create(&tmp)?;
            f.write_all(data)?;
            f.sync_all()?;
        }
        if backup && path.is_file() {
            fs::copy(path, sibling(path, ".bak"))?;
        }
        fs::rename(&tmp, path)?;
        sync_parent_dir(path);
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

/// `save_atomic`: raw bytes in the request body, the target path (percent-encoded) in `x-path`, `x-backup: 1` to keep a `.bak`.
/// The path must be in the app data folder or a file the user picked in a native dialog, like the fs plugin's own
/// commands: this command must not become a way around the capability system.
#[tauri::command]
fn save_atomic(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok());
    let encoded = header("x-path").ok_or("missing x-path header")?;
    let decoded = percent_encoding::percent_decode_str(encoded)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    let path = PathBuf::from(decoded.as_ref());
    let backup = header("x-backup") == Some("1");

    if !path.is_absolute() || path.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(format!("forbidden path: {}", path.display()));
    }
    // Allowed: the app data folder (settings, recents, recovery copies), or a file the user picked in a native dialog
    // (the fs plugin's runtime scope, which the persisted-scope plugin restores after a restart). The capability file's
    // `fs:scope` only governs the plugin's own commands, so it must not be relied on here.
    let in_app_data = app
        .path()
        .app_data_dir()
        .map(|dir| path.starts_with(dir))
        .unwrap_or(false);
    if !in_app_data && !app.fs_scope().is_allowed(&path) {
        return Err(format!("forbidden path: {}", path.display()));
    }
    atomic_write(&path, data, backup).map_err(|e| format!("{}: {}", path.display(), e))
}

// ───────────────────────────── opening a file from the OS ─────────────────────────────

/// A path the OS handed us (double-click, "Open with", the command line) if it is an existing `.hcad` file; it is added to the
/// fs scope, as a file picked in a dialog would be, so it can be read now and saved back to later.
fn accept_launch_path(app: &AppHandle, path: PathBuf) -> Option<String> {
    let is_project = path
        .extension()
        .map(|e| e.eq_ignore_ascii_case("hcad"))
        .unwrap_or(false);
    if !is_project || !path.is_file() {
        return None;
    }
    app.fs_scope().allow_file(&path).ok()?;
    Some(path.display().to_string())
}

/// Files the OS handed to the running app before the page was ready to hear about them (macOS cold start).
#[derive(Default)]
struct PendingOpens(std::sync::Mutex<Vec<String>>);

/// The project files this process was started with, for the page to open when it loads.
#[tauri::command]
fn launch_files(app: AppHandle) -> Vec<String> {
    let mut files: Vec<String> = std::env::args_os()
        .skip(1)
        .filter_map(|a| accept_launch_path(&app, PathBuf::from(a)))
        .collect();
    if let Ok(mut pending) = app.state::<PendingOpens>().0.lock() {
        files.append(&mut pending);
    }
    files
}

// ───────────────────────── developer harnesses (P2-01 benchmark, P2-02 self-test) ─────────────────────────

fn env_parse<T: std::str::FromStr>(name: &str) -> Option<T> {
    std::env::var(name).ok().and_then(|v| v.trim().parse().ok())
}

fn report_path(var: &str, default_name: &str) -> PathBuf {
    std::env::var(var)
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir().join(default_name))
}

#[derive(serde::Serialize)]
struct BenchConfig {
    seconds: u64,
    instances: Option<u64>,
    dpr: Option<f64>,
    warmup: Option<u64>,
}

/// `HOMECAD_BENCH=<seconds>` makes the app run the rendering benchmark instead of the UI (`pnpm bench:tauri`).
/// `HOMECAD_BENCH_OUT` overrides the output path; `HOMECAD_BENCH_INSTANCES`, `_DPR` and `_WARMUP` tune the scene.
#[tauri::command]
fn bench_mode() -> Option<BenchConfig> {
    std::env::var("HOMECAD_BENCH").ok().map(|v| BenchConfig {
        seconds: v.trim().parse().unwrap_or(8),
        instances: env_parse("HOMECAD_BENCH_INSTANCES"),
        dpr: env_parse("HOMECAD_BENCH_DPR"),
        warmup: env_parse("HOMECAD_BENCH_WARMUP"),
    })
}

#[tauri::command]
fn bench_report(app: AppHandle, report: String) -> Result<String, String> {
    let path = report_path("HOMECAD_BENCH_OUT", "homecad-bench.json");
    fs::write(&path, &report).map_err(|e| e.to_string())?;
    println!("HOMECAD_BENCH_REPORT {}", path.display());
    app.exit(0);
    Ok(path.display().to_string())
}

/// `HOMECAD_SELFTEST=1` runs the platform self-test against the real plugins and scopes (native dialogs cannot be
/// scripted, so this is how CI proves the capability configuration actually works), writes a JSON report and exits
/// with status 0 (all passed) or 1.
#[tauri::command]
fn selftest_mode() -> bool {
    std::env::var("HOMECAD_SELFTEST").map(|v| v == "1").unwrap_or(false)
}

#[tauri::command]
fn selftest_report(app: AppHandle, report: String, passed: bool) -> Result<(), String> {
    let path = report_path("HOMECAD_SELFTEST_OUT", "homecad-selftest.json");
    fs::write(&path, &report).map_err(|e| e.to_string())?;
    println!("HOMECAD_SELFTEST {} {}", if passed { "PASSED" } else { "FAILED" }, path.display());
    app.exit(if passed { 0 } else { 1 });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PendingOpens::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Remembers files the user picked in dialogs, so "Open recent" keeps working after a restart. Must come after fs.
        .plugin(tauri_plugin_persisted_scope::init())
        .invoke_handler(tauri::generate_handler![
            save_atomic,
            launch_files,
            bench_mode,
            bench_report,
            selftest_mode,
            selftest_report
        ])
        .build(tauri::generate_context!())
        .expect("error while building HomeCAD")
        .run(|_app, _event| {
            // macOS hands a double-clicked file to the running app as an event, not as an argument
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                use tauri::Emitter;
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        if let Some(p) = accept_launch_path(_app, path) {
                            if let Ok(mut pending) = _app.state::<PendingOpens>().0.lock() {
                                pending.push(p.clone());
                            }
                            let _ = _app.emit("open-file", p);
                        }
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("homecad-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn creates_a_new_file_without_leaving_a_temp() {
        let d = dir("create");
        let p = d.join("a.hcad");
        atomic_write(&p, b"one", true).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"one");
        assert!(!sibling(&p, ".tmp").exists());
        assert!(!sibling(&p, ".bak").exists(), "nothing to back up the first time");
    }

    #[test]
    fn keeps_the_previous_version_as_bak() {
        let d = dir("bak");
        let p = d.join("a.hcad");
        atomic_write(&p, b"one", true).unwrap();
        atomic_write(&p, b"two", true).unwrap();
        atomic_write(&p, b"three", true).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"three");
        assert_eq!(fs::read(sibling(&p, ".bak")).unwrap(), b"two");
        assert!(!sibling(&p, ".tmp").exists());
    }

    #[test]
    fn no_backup_when_not_asked() {
        let d = dir("nobak");
        let p = d.join("a.csv");
        atomic_write(&p, b"1", false).unwrap();
        atomic_write(&p, b"2", false).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"2");
        assert!(!sibling(&p, ".bak").exists());
    }

    #[test]
    fn a_failed_write_leaves_the_original_and_no_temp() {
        let d = dir("fail");
        let p = d.join("a.hcad");
        atomic_write(&p, b"keep me", true).unwrap();
        // a directory squatting on the temp name makes File::create fail
        fs::create_dir(sibling(&p, ".tmp")).unwrap();
        assert!(atomic_write(&p, b"new", true).is_err());
        assert_eq!(fs::read(&p).unwrap(), b"keep me");
    }

    #[test]
    fn replaces_large_files_whole() {
        let d = dir("big");
        let p = d.join("big.hcad");
        let big = vec![7u8; 5_000_000];
        atomic_write(&p, &big, true).unwrap();
        atomic_write(&p, &vec![9u8; 10], true).unwrap();
        assert_eq!(fs::read(&p).unwrap(), vec![9u8; 10]);
        assert_eq!(fs::read(sibling(&p, ".bak")).unwrap().len(), 5_000_000);
    }

    #[test]
    fn missing_parent_directory_is_an_error_not_a_panic() {
        let d = dir("noparent");
        assert!(atomic_write(&d.join("nope").join("a.hcad"), b"x", true).is_err());
    }
}
