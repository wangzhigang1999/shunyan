//! Media file import is removed in this streamlined cloud-only build.

use tauri::Runtime;

/// Stub file picker returning no paths (media import is disabled).
pub async fn pick<R: Runtime>(_app: &tauri::AppHandle<R>, _title: &str, _media: &str, _all: &str) -> Vec<String> {
    Vec::new()
}
