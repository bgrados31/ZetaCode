use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Manager;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalProjectInfo {
    pub name: String,
    pub path: String,
    pub git_branch: String,
    pub is_git_repo: bool,
}

fn detect_git_branch(dir: &Path) -> (String, bool) {
    let output = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(dir)
        .output();

    match output {
        Ok(out) if out.status.success() => {
            let branch = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if branch.is_empty() {
                ("main".to_string(), true)
            } else {
                (branch, true)
            }
        }
        _ => ("local".to_string(), false),
    }
}

fn build_project_info(path: &Path) -> Result<LocalProjectInfo, String> {
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("Invalid folder path: {e}"))?;

    if !canonical.is_dir() {
        return Err("Selected path is not a directory".to_string());
    }

    let name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Project")
        .to_string();

    let (git_branch, is_git_repo) = detect_git_branch(&canonical);

    // Normalize Windows extended-length prefix (\\?\) for clean UI display
    let raw_path = canonical.to_string_lossy().to_string();
    let clean_path = raw_path
        .strip_prefix(r"\\?\")
        .unwrap_or(&raw_path)
        .replace('\\', "/");

    Ok(LocalProjectInfo {
        name,
        path: clean_path,
        git_branch,
        is_git_repo,
    })
}

/// Validates and inspects a local folder path for Git metadata without blocking the UI thread.
#[tauri::command]
async fn inspect_local_folder(path: String) -> Result<LocalProjectInfo, String> {
    tauri::async_runtime::spawn_blocking(move || build_project_info(Path::new(&path)))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

/// Opens a native OS folder picker dialog and returns the selected folder's project metadata.
#[tauri::command]
async fn pick_local_folder() -> Result<Option<LocalProjectInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let script = r#"
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = 'Select a local project folder for ZetaCode'
$dialog.ShowNewFolderButton = $true
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dialog.SelectedPath
}
"#;
            let output = Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", script])
                .output()
                .map_err(|e| format!("Failed to open folder picker: {e}"))?;

            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                return Ok(None);
            }
            build_project_info(Path::new(&selected)).map(Some)
        }

        #[cfg(not(target_os = "windows"))]
        {
            Err("Native folder picker is currently implemented for Windows; enter a path manually.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Clones a GitHub repository (`owner/repo` or https URL) into a local folder asynchronously.
#[tauri::command]
async fn clone_github_repo(
    repo_url: String,
    parent_dir: Option<String>,
) -> Result<LocalProjectInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = repo_url.trim().trim_end_matches('/');
        if trimmed.is_empty() {
            return Err("Repository URL or owner/repo is required".to_string());
        }

        let normalized_url = if trimmed.starts_with("http://")
            || trimmed.starts_with("https://")
            || trimmed.starts_with("git@")
        {
            trimmed.to_string()
        } else {
            format!("https://github.com/{trimmed}.git")
        };

        let repo_name = normalized_url
            .rsplit('/')
            .next()
            .unwrap_or("repo")
            .trim_end_matches(".git")
            .to_string();

        if repo_name.is_empty() || repo_name.contains("..") {
            return Err("Invalid repository name".to_string());
        }

        let base_dir = match parent_dir.filter(|s| !s.trim().is_empty()) {
            Some(dir) => PathBuf::from(dir.trim()),
            None => {
                let home = std::env::var("USERPROFILE")
                    .or_else(|_| std::env::var("HOME"))
                    .unwrap_or_else(|_| ".".to_string());
                PathBuf::from(home).join("Projects")
            }
        };

        std::fs::create_dir_all(&base_dir)
            .map_err(|e| format!("Failed to prepare target directory: {e}"))?;

        let target_dir = base_dir.join(&repo_name);
        if target_dir.exists() {
            return build_project_info(&target_dir);
        }

        let output = Command::new("git")
            .args(["clone", "--depth", "1", &normalized_url])
            .arg(&target_dir)
            .output()
            .map_err(|e| format!("Failed to run git clone: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "git clone failed".to_string()
            } else {
                stderr
            });
        }

        build_project_info(&target_dir)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_acrylic(&window, Some((10, 10, 12, 210)));
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            inspect_local_folder,
            pick_local_folder,
            clone_github_repo
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
