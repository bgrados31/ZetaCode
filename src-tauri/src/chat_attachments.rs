//! Chat attachments: pasted images saved to disk so agents can open them by path, image
//! previews for chips, and opening an attached path/URL with the OS default app.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

/// Pasted images are capped so a huge clipboard can't fill the disk or freeze the IPC bridge.
const MAX_ATTACHMENT_BYTES: usize = 25 * 1024 * 1024;
/// Previews are rendered as data URLs; keep them small enough to stay snappy.
const MAX_PREVIEW_BYTES: u64 = 15 * 1024 * 1024;
const SAVE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "md", "txt"];

fn home() -> PathBuf {
    PathBuf::from(
        std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string()),
    )
}

fn attachments_dir() -> PathBuf {
    home().join(".zetacode").join("attachments")
}

fn image_mime(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => return None,
    })
}

/// Saves a pasted attachment (base64) under `~/.zetacode/attachments` and returns its absolute
/// path. Only a fixed set of extensions is accepted, and the file name is generated here, so the
/// frontend can never choose where bytes land.
#[tauri::command]
pub async fn save_chat_attachment(data_base64: String, extension: String) -> Result<String, String> {
    let ext = extension.trim().trim_start_matches('.').to_ascii_lowercase();
    if !SAVE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("Unsupported attachment type: .{ext}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = STANDARD
            .decode(data_base64.as_bytes())
            .map_err(|e| format!("Invalid attachment data: {e}"))?;
        if bytes.is_empty() || bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err("Attachment is empty or larger than 25 MB".to_string());
        }
        let dir = attachments_dir();
        std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create attachments folder: {e}"))?;
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let path = dir.join(format!("paste-{stamp}.{ext}"));
        std::fs::write(&path, &bytes).map_err(|e| format!("Cannot save attachment: {e}"))?;
        Ok(path.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Returns a `data:` URL for an image the user attached or referenced, so chips can show a
/// thumbnail without enabling Tauri's broader asset protocol. Non-images are rejected.
#[tauri::command]
pub async fn read_image_data_url(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = PathBuf::from(path.trim().trim_matches('"'))
            .canonicalize()
            .map_err(|e| format!("Invalid path: {e}"))?;
        let mime = image_mime(&canonical).ok_or("Not an image file")?;
        let meta = std::fs::metadata(&canonical).map_err(|e| format!("Cannot read image: {e}"))?;
        if !meta.is_file() || meta.len() > MAX_PREVIEW_BYTES {
            return Err("Image is missing or too large to preview".to_string());
        }
        let bytes = std::fs::read(&canonical).map_err(|e| format!("Cannot read image: {e}"))?;
        Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Opens an existing file or folder with the OS default application (user clicked a chip).
#[tauri::command]
pub async fn open_path_default(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = PathBuf::from(path.trim().trim_matches('"'))
            .canonicalize()
            .map_err(|e| format!("Path not found: {e}"))?;
        let display = canonical.to_string_lossy().trim_start_matches(r"\\?\").to_string();
        #[cfg(target_os = "windows")]
        let result = std::process::Command::new("explorer").arg(&display).spawn();
        #[cfg(target_os = "macos")]
        let result = std::process::Command::new("open").arg(&display).spawn();
        #[cfg(target_os = "linux")]
        let result = std::process::Command::new("xdg-open").arg(&display).spawn();
        result.map(|_| ()).map_err(|e| format!("Cannot open {display}: {e}"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_image_types() {
        assert_eq!(image_mime(Path::new("a/b.PNG")), Some("image/png"));
        assert_eq!(image_mime(Path::new("a/b.jpeg")), Some("image/jpeg"));
        assert_eq!(image_mime(Path::new("a/b.exe")), None);
    }
}
