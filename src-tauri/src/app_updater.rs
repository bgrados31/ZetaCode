//! In-app self-update without the signed Tauri updater plugin.
//!
//! The latest GitHub release already carries a per-asset `sha256` digest, so ZetaCode downloads
//! the installer for this platform, verifies that digest, hands it to a small detached helper and
//! exits; the helper waits for this process to end, installs, and relaunches ZetaCode.
//! Why not `tauri-plugin-updater`: it needs a signing key pair, which is deferred for now.

use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::silent_command;

const LATEST_RELEASE_API: &str = "https://api.github.com/repos/bgrados31/ZetaCode/releases/latest";

/// Latest release metadata as JSON: anonymous GitHub API first, the signed-in `gh` CLI second.
pub(crate) fn fetch_latest_release() -> Option<serde_json::Value> {
    let current = env!("CARGO_PKG_VERSION");
    let curl = silent_command("curl")
        .args([
            "-fsSL",
            "--max-time",
            "8",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            &format!("User-Agent: ZetaCode/{current}"),
            LATEST_RELEASE_API,
        ])
        .output()
        .ok()
        .filter(|o| o.status.success());
    let out = curl.or_else(|| {
        silent_command("gh")
            .args(["api", "repos/bgrados31/ZetaCode/releases/latest"])
            .output()
            .ok()
            .filter(|o| o.status.success())
    })?;
    serde_json::from_slice(&out.stdout).ok()
}

struct Asset {
    name: String,
    url: String,
    size: u64,
    sha256: Option<String>,
}

/// Which release asset can update this install in place. `None` = this install kind can't
/// self-update (e.g. a .deb, which needs root), so the UI falls back to the release page.
fn pick_asset(release: &serde_json::Value) -> Option<Asset> {
    let wanted: Box<dyn Fn(&str) -> bool> = if cfg!(target_os = "windows") {
        Box::new(|n: &str| n.ends_with("-setup.exe"))
    } else if cfg!(target_os = "macos") {
        let arch = if cfg!(target_arch = "aarch64") { "aarch64" } else { "x64" };
        let file = format!("ZetaCode_{arch}.app.tar.gz");
        Box::new(move |n: &str| n == file)
    } else if std::env::var_os("APPIMAGE").is_some() {
        Box::new(|n: &str| n.ends_with(".AppImage"))
    } else {
        return None;
    };
    release.get("assets")?.as_array()?.iter().find_map(|a| {
        let name = a.get("name")?.as_str()?;
        if !wanted(name) {
            return None;
        }
        Some(Asset {
            name: name.to_string(),
            url: a.get("browser_download_url")?.as_str()?.to_string(),
            size: a.get("size").and_then(|v| v.as_u64()).unwrap_or(0),
            sha256: a
                .get("digest")
                .and_then(|v| v.as_str())
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(str::to_lowercase),
        })
    })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    phase: &'static str,
    downloaded: u64,
    total: u64,
}

fn emit(app: &AppHandle, phase: &'static str, downloaded: u64, total: u64) {
    let _ = app.emit("app-update-progress", Progress { phase, downloaded, total });
}

fn download(app: &AppHandle, asset: &Asset, dest: &Path) -> Result<(), String> {
    let mut child = silent_command("curl")
        .args(["-fsSL", "--max-time", "1200", "-o"])
        .arg(dest)
        .arg(&asset.url)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start the download: {e}"))?;
    loop {
        let done = child.try_wait().map_err(|e| e.to_string())?;
        let got = std::fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
        emit(app, "downloading", got, asset.size);
        if let Some(status) = done {
            if status.success() {
                return Ok(());
            }
            let mut err = String::new();
            if let Some(mut s) = child.stderr.take() {
                let _ = s.read_to_string(&mut err);
            }
            return Err(format!("Download failed: {}", err.trim()));
        }
        std::thread::sleep(Duration::from_millis(300));
    }
}

fn verify(path: &Path, expected: Option<&str>) -> Result<(), String> {
    let Some(expected) = expected else { return Ok(()) };
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if actual == expected {
        Ok(())
    } else {
        let _ = std::fs::remove_file(path);
        Err("The downloaded update failed its integrity check; nothing was installed.".into())
    }
}

/// Starts the detached helper that waits for ZetaCode to exit, installs, and relaunches.
fn spawn_installer(package: &Path) -> Result<(), String> {
    let pid = std::process::id();
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let exe = package.to_string_lossy().replace('\'', "''");
        // /P passive (progress bar only), /UPDATE keeps settings & shortcuts, /R relaunches.
        let script = format!(
            "Wait-Process -Id {pid} -Timeout 60 -ErrorAction SilentlyContinue; \
             Start-Process -FilePath '{exe}' -ArgumentList '/P','/UPDATE','/R'"
        );
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
            .creation_flags(DETACHED_PROCESS | CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Could not start the installer: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let q = |p: &Path| format!("'{}'", p.to_string_lossy().replace('\'', "'\\''"));
        let script = if cfg!(target_os = "macos") {
            // current_exe = ZetaCode.app/Contents/MacOS/zetacode → replace the whole bundle.
            let bundle = std::env::current_exe()
                .ok()
                .and_then(|p| p.ancestors().nth(3).map(Path::to_path_buf))
                .filter(|p| p.extension().is_some_and(|e| e == "app"))
                .ok_or("ZetaCode is not running from an .app bundle")?;
            let stage = package.with_extension("staged");
            format!(
                "while kill -0 {pid} 2>/dev/null; do sleep 0.3; done; \
                 rm -rf {s}; mkdir -p {s} && tar -xzf {pkg} -C {s} && \
                 rm -rf {b} && ditto {s}/ZetaCode.app {b} && \
                 xattr -dr com.apple.quarantine {b} 2>/dev/null; open {b}",
                s = q(&stage),
                pkg = q(package),
                b = q(&bundle),
            )
        } else {
            let target = std::path::PathBuf::from(std::env::var_os("APPIMAGE").ok_or("Not an AppImage")?);
            format!(
                "while kill -0 {pid} 2>/dev/null; do sleep 0.3; done; \
                 chmod +x {pkg} && mv -f {pkg} {t} && (setsid {t} >/dev/null 2>&1 &)",
                pkg = q(package),
                t = q(&target),
            )
        };
        std::process::Command::new("sh")
            .args(["-c", &script])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Could not start the installer: {e}"))?;
    }
    Ok(())
}

/// Downloads, verifies and installs the latest release, then quits so the helper can replace
/// the app. Errors starting with `UNSUPPORTED:` carry the release page URL for a manual download.
#[tauri::command]
pub async fn install_app_update(app: AppHandle) -> Result<(), String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let release = fetch_latest_release().ok_or("GitHub releases are unreachable right now")?;
        let page = release
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("https://github.com/bgrados31/ZetaCode/releases")
            .to_string();
        let asset = pick_asset(&release).ok_or_else(|| format!("UNSUPPORTED:{page}"))?;
        let tag = release.get("tag_name").and_then(|v| v.as_str()).unwrap_or("latest");
        let dir = std::env::temp_dir().join("zetacode-update").join(tag);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let dest = dir.join(&asset.name);

        download(&handle, &asset, &dest)?;
        emit(&handle, "verifying", asset.size, asset.size);
        verify(&dest, asset.sha256.as_deref())?;
        emit(&handle, "installing", asset.size, asset.size);
        spawn_installer(&dest)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))??;

    // Give the UI a moment to show "Restarting…" before the window goes away.
    tauri::async_runtime::spawn(async move {
        tokio_sleep(Duration::from_millis(700)).await;
        app.exit(0);
    });
    Ok(())
}

async fn tokio_sleep(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}
