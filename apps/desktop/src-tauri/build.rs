use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    emit_app_version();
    tauri_build::build();
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "windows" {
        let resource = PathBuf::from(std::env::var("OUT_DIR").unwrap_or_default()).join("resource.lib");
        if resource.exists() {
            println!("cargo:rustc-link-arg-tests={}", resource.display());
        }
    }
}

/// The app version as `VOLTIP_APP_VERSION`.
fn emit_app_version() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let conf = dir.join("tauri.conf.json");
    println!("cargo:rerun-if-changed={}", conf.display());
    let version = match json_field(&conf, "version") {
        Ok(v) if v.ends_with(".json") => {
            let package = dir.join(&v);
            println!("cargo:rerun-if-changed={}", package.display());
            json_field(&package, "version")
        }
        other => other,
    };
    match version {
        Ok(version) => println!("cargo:rustc-env=VOLTIP_APP_VERSION={version}"),
        Err(e) => panic!("no app version: {e}"),
    }
}

fn json_field(path: &std::path::Path, key: &str) -> Result<String, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
    value.get(key).and_then(serde_json::Value::as_str).map(str::to_owned).ok_or_else(|| format!("{}: no string `{key}`", path.display()))
}
