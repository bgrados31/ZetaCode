use serde::Serialize;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
const ES_CONTINUOUS: u32 = 0x8000_0000;
#[cfg(target_os = "windows")]
const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;

#[cfg(target_os = "windows")]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn SetThreadExecutionState(es_flags: u32) -> u32;
}

static KEEP_AWAKE_ENABLED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(true);

fn start_keep_awake_thread() {
    std::thread::spawn(|| {
        let mut last_state: Option<bool> = None;
        loop {
            let enabled = KEEP_AWAKE_ENABLED.load(std::sync::atomic::Ordering::Relaxed);
            #[cfg(target_os = "windows")]
            {
                // Apply on change and periodically refresh ES_SYSTEM_REQUIRED (never ES_DISPLAY_REQUIRED,
                // so the laptop screen turns off normally while CPU/Wi-Fi/agents stay alive).
                if last_state != Some(enabled) || enabled {
                    unsafe {
                        let flags = if enabled {
                            ES_CONTINUOUS | ES_SYSTEM_REQUIRED
                        } else {
                            ES_CONTINUOUS
                        };
                        SetThreadExecutionState(flags);
                    }
                    last_state = Some(enabled);
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = (enabled, &mut last_state);
            }
            std::thread::sleep(Duration::from_secs(25));
        }
    });
}

/// Prevents Windows from entering Sleep/Standby while still letting the laptop display turn off.
#[tauri::command]
fn set_keep_awake(enabled: bool) -> bool {
    KEEP_AWAKE_ENABLED.store(enabled, std::sync::atomic::Ordering::Relaxed);
    #[cfg(target_os = "windows")]
    unsafe {
        let flags = if enabled {
            ES_CONTINUOUS | ES_SYSTEM_REQUIRED
        } else {
            ES_CONTINUOUS
        };
        SetThreadExecutionState(flags);
    }
    enabled
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalProjectInfo {
    pub name: String,
    pub path: String,
    pub git_branch: String,
    pub is_git_repo: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileDiff {
    pub id: String,
    pub path: String,
    pub kind: String,
    pub additions: usize,
    pub deletions: usize,
    pub diff: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitWorktreeInfo {
    pub path: String,
    pub branch: String,
    pub is_main: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedProviderCli {
    pub id: String,
    pub installed: bool,
    pub source: String, // "system" | "managed" | "none"
    pub version: Option<String>,
    pub executable_path: Option<String>,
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

/// Opens a modern native OS File Explorer folder picker (Windows IFileDialog / macOS NSOpenPanel)
/// and returns the selected folder's project metadata without blocking the UI thread.
#[tauri::command]
async fn pick_local_folder() -> Result<Option<LocalProjectInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let picked = rfd::FileDialog::new()
            .set_title("Open project folder in ZetaCode")
            .pick_folder();

        match picked {
            Some(path) => build_project_info(&path).map(Some),
            None => Ok(None),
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

/// Opens a validated local file or folder path in the user's configured external editor.
#[tauri::command]
async fn open_in_editor(path: String, editor: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = Path::new(path.trim())
            .canonicalize()
            .map_err(|e| format!("Cannot resolve path '{path}': {e}"))?;

        let clean = canonical.to_string_lossy().to_string();
        let target = clean.strip_prefix(r"\\?\").unwrap_or(&clean).to_string();

        let bin = match editor.to_lowercase().as_str() {
            "vscode" | "code" => "code",
            "cursor" => "cursor",
            "antigravity" | "agy" => "antigravity",
            "zed" => "zed",
            _ => "code",
        };

        #[cfg(target_os = "windows")]
        let spawn_result = Command::new("cmd")
            .args(["/C", "start", "", bin, &target])
            .spawn();

        #[cfg(not(target_os = "windows"))]
        let spawn_result = Command::new(bin).arg(&target).spawn();

        spawn_result
            .map(|_| ())
            .map_err(|e| format!("Failed to launch {bin}: {e}"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Reads live Git modified/created/deleted files and unified diffs for a local repository.
#[tauri::command]
async fn get_git_diffs(repo_path: String) -> Result<Vec<GitFileDiff>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = Path::new(repo_path.trim())
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;

        if !canonical.is_dir() {
            return Err("Repository path is not a directory".to_string());
        }

        let status_out = Command::new("git")
            .args(["status", "--porcelain"])
            .current_dir(&canonical)
            .output()
            .map_err(|e| format!("Failed to execute git status: {e}"))?;

        if !status_out.status.success() {
            return Ok(Vec::new());
        }

        let stdout = String::from_utf8_lossy(&status_out.stdout);
        let mut results = Vec::new();

        for line in stdout.lines().take(40) {
            if line.len() < 4 {
                continue;
            }
            let code = &line[0..2];
            let rel_path = line[3..].trim().trim_matches('"').replace('\\', "/");
            if rel_path.is_empty() {
                continue;
            }

            let kind = if code.contains('?') || code.contains('A') {
                "created"
            } else if code.contains('D') {
                "deleted"
            } else {
                "modified"
            };

            let diff_text = if kind == "created" {
                let full_file = canonical.join(&rel_path);
                match std::fs::read_to_string(&full_file) {
                    Ok(content) => {
                        let lines: Vec<&str> = content.lines().take(200).collect();
                        let mut buf = format!("@@ -0,0 +1,{} @@ {}\n", lines.len(), rel_path);
                        for l in lines {
                            buf.push('+');
                            buf.push_str(l);
                            buf.push('\n');
                        }
                        buf
                    }
                    Err(_) => format!("@@ -0,0 +1,1 @@ {rel_path}\n+ [Binary or unreadable file]"),
                }
            } else {
                let diff_out = Command::new("git")
                    .args(["diff", "HEAD", "--", &rel_path])
                    .current_dir(&canonical)
                    .output();
                match diff_out {
                    Ok(out) if out.status.success() => {
                        let raw = String::from_utf8_lossy(&out.stdout).to_string();
                        if raw.trim().is_empty() {
                            format!("@@ -1,1 +1,1 @@ {rel_path}\n (staged or mode change)")
                        } else {
                            raw
                        }
                    }
                    _ => String::new(),
                }
            };

            let mut additions = 0usize;
            let mut deletions = 0usize;
            for dl in diff_text.lines() {
                if dl.starts_with('+') && !dl.starts_with("+++") {
                    additions += 1;
                } else if dl.starts_with('-') && !dl.starts_with("---") {
                    deletions += 1;
                }
            }

            results.push(GitFileDiff {
                id: format!("git-{rel_path}"),
                path: rel_path,
                kind: kind.to_string(),
                additions,
                deletions,
                diff: diff_text,
            });
        }

        Ok(results)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Lists all Git worktrees associated with a local repository without blocking the UI.
#[tauri::command]
async fn list_git_worktrees(repo_path: String) -> Result<Vec<GitWorktreeInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = Path::new(repo_path.trim())
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;

        let out = Command::new("git")
            .args(["worktree", "list", "--porcelain"])
            .current_dir(&canonical)
            .output()
            .map_err(|e| format!("Failed to list git worktrees: {e}"))?;

        if !out.status.success() {
            return Ok(Vec::new());
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let mut worktrees = Vec::new();
        let mut cur_path: Option<String> = None;
        let mut cur_branch = String::from("detached");

        for line in stdout.lines() {
            if let Some(p) = line.strip_prefix("worktree ") {
                if let Some(prev) = cur_path.take() {
                    worktrees.push(GitWorktreeInfo {
                        path: prev.replace('\\', "/"),
                        branch: cur_branch.clone(),
                        is_main: worktrees.is_empty(),
                    });
                    cur_branch = String::from("detached");
                }
                cur_path = Some(p.trim().to_string());
            } else if let Some(b) = line.strip_prefix("branch refs/heads/") {
                cur_branch = b.trim().to_string();
            }
        }

        if let Some(last) = cur_path {
            worktrees.push(GitWorktreeInfo {
                path: last.replace('\\', "/"),
                branch: cur_branch,
                is_main: worktrees.is_empty(),
            });
        }

        Ok(worktrees)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

fn find_executable_in_path(bins: &[&str]) -> Option<String> {
    for bin in bins {
        #[cfg(target_os = "windows")]
        let out = Command::new("where.exe").arg(bin).output();
        #[cfg(not(target_os = "windows"))]
        let out = Command::new("which").arg(bin).output();

        if let Ok(o) = out {
            if o.status.success() {
                if let Some(first) = String::from_utf8_lossy(&o.stdout)
                    .lines()
                    .map(str::trim)
                    .find(|l| !l.is_empty())
                {
                    return Some(first.replace('\\', "/"));
                }
            }
        }
    }
    None
}

fn read_cli_version(exe: &str) -> Option<String> {
    #[cfg(target_os = "windows")]
    let out = Command::new("cmd").args(["/C", exe, "--version"]).output();
    #[cfg(not(target_os = "windows"))]
    let out = Command::new(exe).arg("--version").output();

    let o = out.ok()?;
    let text = if o.status.success() {
        String::from_utf8_lossy(&o.stdout).to_string()
    } else {
        String::from_utf8_lossy(&o.stderr).to_string()
    };
    text.lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(|s| s.chars().take(48).collect())
}

/// Scans the user's system PATH and ZetaCode's isolated managed runtimes folder
/// to detect installed agent CLIs without blocking the UI thread.
#[tauri::command]
async fn detect_installed_providers() -> Result<Vec<DetectedProviderCli>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        let managed_root = PathBuf::from(home).join(".zetacode").join("runtimes");

        let specs: [(&str, &[&str]); 5] = [
            ("claude", &["claude"]),
            ("codex", &["codex"]),
            ("opencode", &["opencode"]),
            ("antigravity", &["agy", "antigravity"]),
            ("gemini", &["gemini"]),
        ];

        let mut results = Vec::with_capacity(specs.len());
        for (id, bins) in specs {
            if let Some(sys_path) = find_executable_in_path(bins) {
                let version = read_cli_version(&sys_path);
                results.push(DetectedProviderCli {
                    id: id.to_string(),
                    installed: true,
                    source: "system".to_string(),
                    version,
                    executable_path: Some(sys_path),
                });
                continue;
            }

            let managed_dir = managed_root.join(id);
            if managed_dir.exists() {
                results.push(DetectedProviderCli {
                    id: id.to_string(),
                    installed: true,
                    source: "managed".to_string(),
                    version: Some("managed".to_string()),
                    executable_path: Some(managed_dir.to_string_lossy().replace('\\', "/")),
                });
                continue;
            }

            results.push(DetectedProviderCli {
                id: id.to_string(),
                installed: false,
                source: "none".to_string(),
                version: None,
                executable_path: None,
            });
        }

        Ok(results)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Creates an isolated profile directory (`~/.zetacode/profiles/<provider>/<profile>`)
/// so multiple accounts of the same provider can run concurrently in separate threads.
#[tauri::command]
async fn create_provider_profile(provider_id: String, profile_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_provider: String = provider_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        let safe_profile: String = profile_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if safe_provider.is_empty() || safe_profile.is_empty() {
            return Err("Invalid provider or profile identifier".to_string());
        }

        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        let dir = PathBuf::from(home)
            .join(".zetacode")
            .join("profiles")
            .join(safe_provider)
            .join(safe_profile);

        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create isolated profile directory: {e}"))?;

        Ok(dir.to_string_lossy().replace('\\', "/"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Installs a provider CLI cleanly into `~/.zetacode/runtimes/<provider>` without touching global PATH.
#[tauri::command]
async fn install_managed_provider(provider_id: String) -> Result<DetectedProviderCli, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pkg = match provider_id.as_str() {
            "claude-code" | "claude" => "@anthropic-ai/claude-code",
            "codex" => "@openai/codex",
            "opencode" => "opencode-ai",
            "gemini" => "@google/gemini-cli",
            "antigravity" => {
                return Err(
                    "Antigravity (agy) uses its native installer; install it via agy and click Scan PC."
                        .to_string(),
                );
            }
            _ => return Err(format!("Unsupported managed provider: {provider_id}")),
        };

        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        let runtime_dir = PathBuf::from(home)
            .join(".zetacode")
            .join("runtimes")
            .join(&provider_id);

        std::fs::create_dir_all(&runtime_dir)
            .map_err(|e| format!("Failed to create runtime directory: {e}"))?;

        #[cfg(target_os = "windows")]
        let output = Command::new("cmd")
            .args(["/C", "bun", "add", pkg])
            .current_dir(&runtime_dir)
            .output()
            .or_else(|_| {
                Command::new("cmd")
                    .args(["/C", "npm", "install", "--no-audit", "--no-fund", pkg])
                    .current_dir(&runtime_dir)
                    .output()
            })
            .map_err(|e| format!("Failed to run bun/npm installer: {e}"))?;

        #[cfg(not(target_os = "windows"))]
        let output = Command::new("bun")
            .args(["add", pkg])
            .current_dir(&runtime_dir)
            .output()
            .or_else(|_| {
                Command::new("npm")
                    .args(["install", "--no-audit", "--no-fund", pkg])
                    .current_dir(&runtime_dir)
                    .output()
            })
            .map_err(|e| format!("Failed to run bun/npm installer: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                format!("Failed to install {pkg}")
            } else {
                stderr.chars().take(240).collect()
            });
        }

        Ok(DetectedProviderCli {
            id: provider_id,
            installed: true,
            source: "managed".to_string(),
            version: Some("latest".to_string()),
            executable_path: Some(runtime_dir.to_string_lossy().replace('\\', "/")),
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Cleanly deletes an isolated `~/.zetacode/runtimes/<provider>` folder.
#[tauri::command]
async fn uninstall_managed_provider(provider_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_id: String = provider_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if safe_id.is_empty() {
            return Err("Invalid provider id".to_string());
        }

        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        let runtime_dir = PathBuf::from(home)
            .join(".zetacode")
            .join("runtimes")
            .join(&safe_id);

        if runtime_dir.exists() {
            std::fs::remove_dir_all(&runtime_dir)
                .map_err(|e| format!("Failed to remove managed runtime: {e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Creates an isolated Git worktree for parallel agent execution on a dedicated branch.
#[tauri::command]
async fn create_git_worktree(
    repo_path: String,
    branch_name: String,
) -> Result<GitWorktreeInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = Path::new(repo_path.trim())
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;
        let safe_branch: String = branch_name
            .trim()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '/')
            .collect();
        if safe_branch.is_empty() {
            return Err("Branch name is required".to_string());
        }

        let slug = safe_branch.replace('/', "-");
        let worktrees_root = canonical
            .parent()
            .unwrap_or(&canonical)
            .join(".zetacode-worktrees");
        std::fs::create_dir_all(&worktrees_root)
            .map_err(|e| format!("Failed to prepare worktrees folder: {e}"))?;
        let target = worktrees_root.join(&slug);

        let output = Command::new("git")
            .args(["worktree", "add", "-b", &safe_branch])
            .arg(&target)
            .current_dir(&canonical)
            .output()
            .map_err(|e| format!("Failed to execute git worktree add: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "git worktree add failed".to_string()
            } else {
                stderr
            });
        }

        Ok(GitWorktreeInfo {
            path: target.to_string_lossy().replace('\\', "/"),
            branch: safe_branch,
            is_main: false,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Removes an isolated Git worktree cleanly.
#[tauri::command]
async fn remove_git_worktree(repo_path: String, worktree_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = Path::new(repo_path.trim())
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;

        let output = Command::new("git")
            .args(["worktree", "remove", "--force", worktree_path.trim()])
            .current_dir(&canonical)
            .output()
            .map_err(|e| format!("Failed to execute git worktree remove: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "git worktree remove failed".to_string()
            } else {
                stderr
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

fn is_daemon_alive(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn spawn_detached_daemon(port: u16) -> Result<bool, String> {
    if is_daemon_alive(port) {
        return Ok(false);
    }

    // Prefer a standalone bundled `zeta-daemon.exe` when installed, falling back to `bun run` in dev.
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let bundled = [
                exe_dir.join("zeta-daemon.exe"),
                exe_dir.join("bin").join("zeta-daemon.exe"),
            ]
            .into_iter()
            .find(|p| p.exists());
            if let Some(bin) = bundled {
                let mut cmd = Command::new(bin);
                cmd.env("ZETA_PORT", port.to_string());
                #[cfg(target_os = "windows")]
                cmd.creation_flags(CREATE_NO_WINDOW);
                cmd.spawn()
                    .map_err(|e| format!("Failed to launch bundled ZetaDaemon: {e}"))?;
                return Ok(true);
            }
        }
    }

    // Locate daemon/src/index.ts relative to current working dir or exe parent
    let mut candidates = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("daemon").join("src").join("index.ts"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("daemon").join("src").join("index.ts"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("daemon").join("src").join("index.ts"));
        }
    }

    let entry = candidates
        .into_iter()
        .find(|p| p.exists())
        .ok_or_else(|| "daemon/src/index.ts not found".to_string())?;

    let mut cmd = Command::new("bun");
    cmd.arg("run")
        .arg(&entry)
        .env("ZETA_PORT", port.to_string());

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
        .map_err(|e| format!("Failed to launch detached ZetaDaemon: {e}"))?;
    Ok(true)
}

/// Ensures the detached local `ZetaDaemon` is running on the given port (default 3774).
#[tauri::command]
async fn ensure_daemon_running(port: Option<u16>) -> Result<bool, String> {
    let target_port = port.unwrap_or(3774);
    tauri::async_runtime::spawn_blocking(move || spawn_detached_daemon(target_port))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

/// Exits ZetaCode completely (bypassing the hide-to-tray CloseRequested interceptor).
#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/// Opens `~/.zetacode` (SQLite DB, managed runtimes, isolated profiles) in the OS file manager.
#[tauri::command]
async fn open_data_folder() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        let dir = PathBuf::from(home).join(".zetacode");
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to prepare ~/.zetacode folder: {e}"))?;

        #[cfg(target_os = "windows")]
        let _ = Command::new("explorer").arg(&dir).spawn();
        #[cfg(target_os = "macos")]
        let _ = Command::new("open").arg(&dir).spawn();
        #[cfg(all(unix, not(target_os = "macos")))]
        let _ = Command::new("xdg-open").arg(&dir).spawn();

        Ok(dir.to_string_lossy().replace('\\', "/"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpTestResult {
    pub ok: bool,
    pub summary: String,
    pub tools: Vec<String>,
    pub bridge_reachable: Option<bool>,
    pub stderr: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMcpServer {
    pub name: String,
    pub transport: String,
    pub target: String,
    pub source: String,
}

fn check_executable_on_path(bin: &str) -> bool {
    let mut cmd = if cfg!(target_os = "windows") {
        let mut c = Command::new("where.exe");
        c.arg(bin);
        c
    } else {
        let mut c = Command::new("which");
        c.arg(bin);
        c
    };
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

/// Tests an MCP server live: checks PATH prerequisites, pings optional local app bridges
/// (e.g. Blender :9876), and runs a real JSON-RPC `initialize` + `tools/list` handshake for stdio.
#[tauri::command]
async fn test_mcp_server(
    transport: String,
    target: String,
    local_port: Option<u16>,
) -> Result<McpTestResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bridge_reachable = local_port.map(|port| {
            let addr = SocketAddr::from(([127, 0, 0, 1], port));
            TcpStream::connect_timeout(&addr, Duration::from_millis(350)).is_ok()
        });

        let trimmed = target.trim().to_string();
        if trimmed.is_empty() {
            return Ok(McpTestResult {
                ok: false,
                summary: "Empty MCP command or URL".to_string(),
                tools: vec![],
                bridge_reachable,
                stderr: None,
            });
        }

        if transport == "http" {
            let mut curl = Command::new("curl");
            curl.args(["-sS", "-o", if cfg!(target_os = "windows") { "NUL" } else { "/dev/null" }, "-w", "%{http_code}", "--max-time", "5", &trimmed]);
            #[cfg(target_os = "windows")]
            curl.creation_flags(CREATE_NO_WINDOW);
            match curl.output() {
                Ok(out) => {
                    let code = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    let err_txt = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    let reachable = !code.is_empty() && code != "000";
                    return Ok(McpTestResult {
                        ok: reachable,
                        summary: if reachable {
                            format!("HTTPS endpoint reachable (HTTP {code})")
                        } else {
                            "Could not reach HTTPS endpoint".to_string()
                        },
                        tools: vec![],
                        bridge_reachable,
                        stderr: if err_txt.is_empty() { None } else { Some(err_txt) },
                    });
                }
                Err(e) => {
                    return Ok(McpTestResult {
                        ok: false,
                        summary: format!("HTTP check failed: {e}"),
                        tools: vec![],
                        bridge_reachable,
                        stderr: Some(e.to_string()),
                    });
                }
            }
        }

        // stdio transport: validate executable first
        let first_bin = trimmed.split_whitespace().next().unwrap_or("");
        if !first_bin.is_empty() && !Path::new(first_bin).exists() && !check_executable_on_path(first_bin) {
            let hint = if first_bin == "uvx" || first_bin == "uv" {
                "Executable 'uvx' not found in PATH. Install uv: powershell -c \"irm https://astral.sh/uv/install.ps1 | iex\""
            } else if first_bin == "npx" {
                "Executable 'npx' not found in PATH. Install Node.js LTS or Bun first."
            } else {
                "Executable not found in system PATH."
            };
            return Ok(McpTestResult {
                ok: false,
                summary: format!("Missing binary: {first_bin}"),
                tools: vec![],
                bridge_reachable,
                stderr: Some(hint.to_string()),
            });
        }

        let mut cmd = if cfg!(target_os = "windows") {
            let mut c = Command::new("cmd");
            c.args(["/C", &trimmed]);
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-lc", &trimmed]);
            c
        };
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                return Ok(McpTestResult {
                    ok: false,
                    summary: format!("Failed to start server: {e}"),
                    tools: vec![],
                    bridge_reachable,
                    stderr: Some(e.to_string()),
                });
            }
        };

        if let Some(mut stdin) = child.stdin.take() {
            let init_msg = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2024-11-05\",\"capabilities\":{},\"clientInfo\":{\"name\":\"ZetaCode\",\"version\":\"0.1.0\"}}}\n";
            let notif_msg = "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n";
            let list_msg = "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\",\"params\":{}}\n";
            let _ = stdin.write_all(init_msg.as_bytes());
            let _ = stdin.write_all(notif_msg.as_bytes());
            let _ = stdin.write_all(list_msg.as_bytes());
            let _ = stdin.flush();
        }

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let (tx, rx) = std::sync::mpsc::channel::<(Vec<String>, bool)>();
        if let Some(out) = stdout {
            std::thread::spawn(move || {
                let reader = BufReader::new(out);
                let mut found_tools: Vec<String> = Vec::new();
                let mut initialized = false;
                for line in reader.lines().flatten() {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) {
                        if val.get("id").and_then(|v| v.as_i64()) == Some(1) && val.get("result").is_some() {
                            initialized = true;
                        }
                        if val.get("id").and_then(|v| v.as_i64()) == Some(2) {
                            if let Some(arr) = val
                                .get("result")
                                .and_then(|r| r.get("tools"))
                                .and_then(|t| t.as_array())
                            {
                                for item in arr {
                                    if let Some(name) = item.get("name").and_then(|n| n.as_str()) {
                                        found_tools.push(name.to_string());
                                    }
                                }
                            }
                            let _ = tx.send((found_tools, true));
                            return;
                        }
                    }
                }
                let _ = tx.send((found_tools, initialized));
            });
        }

        let (tools, handshake_ok) = rx
            .recv_timeout(Duration::from_secs(6))
            .unwrap_or((Vec::new(), false));

        let _ = child.kill();
        let _ = child.wait();

        let mut stderr_buf = String::new();
        if let Some(mut err_stream) = stderr {
            let _ = err_stream.read_to_string(&mut stderr_buf);
        }
        let stderr_clean = stderr_buf.trim().to_string();
        let stderr_opt = if stderr_clean.is_empty() {
            None
        } else {
            Some(stderr_clean.chars().take(600).collect())
        };

        let summary = if handshake_ok {
            if let Some(false) = bridge_reachable {
                format!(
                    "MCP ready ({} tools) · Open local app bridge on :{}",
                    tools.len(),
                    local_port.unwrap_or(0)
                )
            } else {
                format!("Connected · {} tools ready", tools.len())
            }
        } else if let Some(true) = bridge_reachable {
            format!(
                "Local app bridge :{} is open, but stdio MCP timed out",
                local_port.unwrap_or(0)
            )
        } else {
            "MCP handshake timed out or exited early".to_string()
        };

        Ok(McpTestResult {
            ok: handshake_ok,
            summary,
            tools,
            bridge_reachable,
            stderr: stderr_opt,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Scans standard Claude Desktop, Claude Code, Cursor, VS Code, and Windsurf MCP configs on this PC.
#[tauri::command]
async fn import_local_mcp_configs() -> Result<Vec<ImportedMcpServer>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_default();
        let appdata = std::env::var("APPDATA").unwrap_or_default();

        let mut candidates: Vec<(String, PathBuf)> = Vec::new();
        if !appdata.is_empty() {
            candidates.push((
                "Claude Desktop".to_string(),
                PathBuf::from(&appdata).join("Claude").join("claude_desktop_config.json"),
            ));
            candidates.push((
                "VS Code".to_string(),
                PathBuf::from(&appdata).join("Code").join("User").join("mcp.json"),
            ));
        }
        if !home.is_empty() {
            candidates.push((
                "Claude Code".to_string(),
                PathBuf::from(&home).join(".claude.json"),
            ));
            candidates.push((
                "Cursor".to_string(),
                PathBuf::from(&home).join(".cursor").join("mcp.json"),
            ));
            candidates.push((
                "Windsurf".to_string(),
                PathBuf::from(&home)
                    .join(".codeium")
                    .join("windsurf")
                    .join("mcp_config.json"),
            ));
        }

        let mut results: Vec<ImportedMcpServer> = Vec::new();
        let mut seen = std::collections::HashSet::<String>::new();

        for (source, path) in candidates {
            let Ok(raw) = std::fs::read_to_string(&path) else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
                continue;
            };
            let map = val
                .get("mcpServers")
                .or_else(|| val.get("servers"))
                .and_then(|v| v.as_object());
            let Some(servers) = map else {
                continue;
            };

            for (name, cfg) in servers {
                let (transport, target) = if let Some(url) = cfg
                    .get("url")
                    .or_else(|| cfg.get("serverUrl"))
                    .and_then(|u| u.as_str())
                {
                    ("http".to_string(), url.to_string())
                } else if let Some(cmd) = cfg.get("command").and_then(|c| c.as_str()) {
                    let args: Vec<String> = cfg
                        .get("args")
                        .and_then(|a| a.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                                .collect()
                        })
                        .unwrap_or_default();
                    let full = if args.is_empty() {
                        cmd.to_string()
                    } else {
                        format!("{cmd} {}", args.join(" "))
                    };
                    ("stdio".to_string(), full)
                } else {
                    continue;
                };

                let dedup = format!("{}::{}", name.to_lowercase(), target.to_lowercase());
                if seen.insert(dedup) {
                    results.push(ImportedMcpServer {
                        name: name.clone(),
                        transport,
                        target,
                        source: source.clone(),
                    });
                }
            }
        }

        Ok(results)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Keep laptop CPU & network awake while allowing the display to turn off
            start_keep_awake_thread();
            // Best-effort silent background start of detached ZetaDaemon
            let _ = spawn_detached_daemon(3774);

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_acrylic(&window, Some((10, 10, 12, 210)));
                }
            }

            // Native System Tray icon so closing the window keeps ZetaCode alive in the taskbar tray
            let show_item = MenuItem::with_id(app, "show", "Open ZetaCode", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "hide", "Hide to Tray", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit ZetaCode", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &hide_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("zetacode-tray")
                .tooltip("ZetaCode — Running in background")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "hide" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.hide();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing with X hides to the Windows System Tray instead of killing running agents
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            inspect_local_folder,
            pick_local_folder,
            clone_github_repo,
            open_in_editor,
            get_git_diffs,
            list_git_worktrees,
            detect_installed_providers,
            create_provider_profile,
            install_managed_provider,
            uninstall_managed_provider,
            create_git_worktree,
            remove_git_worktree,
            ensure_daemon_running,
            quit_app,
            open_data_folder,
            test_mcp_server,
            import_local_mcp_configs,
            set_keep_awake
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
