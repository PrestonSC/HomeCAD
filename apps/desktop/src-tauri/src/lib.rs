use std::path::PathBuf;

/// Keep this crate thin (docs/architecture/overview.md §6): native file/dialog/menu plumbing only.
///
/// Benchmark hooks (P2-01). `HOMECAD_BENCH=<seconds>` makes the app run the rendering benchmark instead of the UI.
/// The page reports back through `bench_report`, which writes the JSON and quits, so one command works on every OS:
/// `pnpm bench:tauri`. `HOMECAD_BENCH_OUT` overrides the output path.
#[derive(serde::Serialize)]
struct BenchConfig {
    seconds: u64,
    instances: Option<u64>,
    dpr: Option<f64>,
    warmup: Option<u64>,
}

fn env_parse<T: std::str::FromStr>(name: &str) -> Option<T> {
    std::env::var(name).ok().and_then(|v| v.trim().parse().ok())
}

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
fn bench_report(app: tauri::AppHandle, report: String) -> Result<String, String> {
    let path = std::env::var("HOMECAD_BENCH_OUT")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir().join("homecad-bench.json"));
    std::fs::write(&path, &report).map_err(|e| e.to_string())?;
    println!("HOMECAD_BENCH_REPORT {}", path.display());
    app.exit(0);
    Ok(path.display().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![bench_mode, bench_report])
        .run(tauri::generate_context!())
        .expect("error while running HomeCAD");
}
