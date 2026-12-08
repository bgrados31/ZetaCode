use serde::Serialize;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};

mod chat_attachments;
mod provider_auth;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Creates a child `Command` that never flashes a console window on Windows.
fn silent_command<S: AsRef<std::ffi::OsStr>>(program: S) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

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
    let output = silent_command("git")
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

        let output = silent_command("git")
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
        let spawn_result = silent_command("cmd")
            .args(["/C", "start", "", bin, &target])
            .spawn();

        #[cfg(not(target_os = "windows"))]
        let spawn_result = silent_command(bin).arg(&target).spawn();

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

        let status_out = silent_command("git")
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
                let diff_out = silent_command("git")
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

        let out = silent_command("git")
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
        let out = silent_command("where.exe").arg(bin).output();
        #[cfg(not(target_os = "windows"))]
        let out = silent_command("which").arg(bin).output();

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
    let out = silent_command("cmd").args(["/C", exe, "--version"]).output();
    #[cfg(not(target_os = "windows"))]
    let out = silent_command(exe).arg("--version").output();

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

        let specs: [(&str, &[&str]); 10] = [
            ("claude", &["claude"]),
            ("codex", &["codex"]),
            ("opencode", &["opencode"]),
            ("antigravity", &["agy", "antigravity"]),
            ("gemini", &["gemini"]),
            ("devin", &["devin"]),
            ("cursor", &["agent", "cursor-agent"]),
            ("grok", &["grok"]),
            ("aider", &["aider"]),
            ("ollama", &["ollama"]),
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
                    "Antigravity ships with its own installer: download it from https://antigravity.google/download, then click Scan PC."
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
        let output = silent_command("cmd")
            .args(["/C", "bun", "add", pkg])
            .current_dir(&runtime_dir)
            .output()
            .or_else(|_| {
                silent_command("cmd")
                    .args(["/C", "npm", "install", "--no-audit", "--no-fund", pkg])
                    .current_dir(&runtime_dir)
                    .output()
            })
            .map_err(|e| format!("Failed to run bun/npm installer: {e}"))?;

        #[cfg(not(target_os = "windows"))]
        let output = silent_command("bun")
            .args(["add", pkg])
            .current_dir(&runtime_dir)
            .output()
            .or_else(|_| {
                silent_command("npm")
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

        let output = silent_command("git")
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

        let output = silent_command("git")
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

    // Prefer a standalone bundled `zeta-daemon` binary when installed, falling back to `bun run` in dev.
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let bundled = [
                exe_dir.join("zeta-daemon.exe"),
                exe_dir.join("zeta-daemon"),
                exe_dir.join("bin").join("zeta-daemon.exe"),
                exe_dir.join("bin").join("zeta-daemon"),
                exe_dir.join("resources").join("bin").join("zeta-daemon.exe"),
                exe_dir.join("resources").join("bin").join("zeta-daemon"),
                exe_dir.join("resources").join("zeta-daemon.exe"),
                exe_dir.join("resources").join("zeta-daemon"),
                exe_dir
                    .parent()
                    .map(|p| p.join("Resources").join("bin").join("zeta-daemon"))
                    .unwrap_or_default(),
            ]
            .into_iter()
            .find(|p| p.exists());
            if let Some(bin) = bundled {
                let mut cmd = silent_command(bin);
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

    let mut cmd = silent_command("bun");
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
        let mut c = silent_command("where.exe");
        c.arg(bin);
        c
    } else {
        let mut c = silent_command("which");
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
            let mut curl = silent_command("curl");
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
            let mut c = silent_command("cmd");
            c.args(["/C", &trimmed]);
            c
        } else {
            let mut c = silent_command("sh");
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

// ============================================================================
// Integrated Terminal, Project File Explorer, GitHub CLI & Git Source Control
// ============================================================================

static TERMINAL_PIDS: OnceLock<Mutex<HashMap<String, u32>>> = OnceLock::new();

fn terminal_pids() -> &'static Mutex<HashMap<String, u32>> {
    TERMINAL_PIDS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TerminalOutputEvent {
    session_id: String,
    stream: String,
    text: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TerminalExitEvent {
    session_id: String,
    exit_code: i32,
    cwd: String,
    duration_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalExecResult {
    exit_code: i32,
    cwd: String,
    duration_ms: u64,
}

/// Executes a shell command in the given working directory, streaming stdout/stderr
/// via Tauri events (`terminal-output` and `terminal-exit`) and tracking `cwd` changes.
#[tauri::command]
async fn terminal_exec(
    app: tauri::AppHandle,
    session_id: String,
    command: String,
    cwd: String,
) -> Result<TerminalExecResult, String> {
    let trimmed_cmd = command.trim().to_string();
    if trimmed_cmd.is_empty() {
        return Ok(TerminalExecResult {
            exit_code: 0,
            cwd,
            duration_ms: 0,
        });
    }

    tauri::async_runtime::spawn_blocking(move || {
        let start = Instant::now();
        let initial_dir = if cwd.trim().is_empty() {
            std::env::current_dir().map_err(|e| format!("Cannot resolve cwd: {e}"))?
        } else {
            let candidate = PathBuf::from(&cwd);
            if candidate.is_dir() {
                candidate
            } else {
                std::env::current_dir().map_err(|e| format!("Invalid cwd '{cwd}': {e}"))?
            }
        };
        let initial_cwd_str = initial_dir.to_string_lossy().to_string();
        let cwd_sentinel = "__ZETA_TERM_CWD__:";

        let mut proc_cmd = {
            #[cfg(target_os = "windows")]
            {
                let wrapped = format!(
                    "$ErrorActionPreference = 'Continue'; \
                     try {{ {trimmed_cmd} }} catch {{ [Console]::Error.WriteLine($_.Exception.Message); $global:LASTEXITCODE = 1 }}; \
                     $__zeta_rc = if ($null -ne $LASTEXITCODE) {{ [int]$LASTEXITCODE }} elseif ($?) {{ 0 }} else {{ 1 }}; \
                     Write-Output ('{cwd_sentinel}' + (Get-Location).Path); \
                     exit $__zeta_rc"
                );
                let mut c = silent_command("powershell");
                c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", &wrapped]);
                c.creation_flags(CREATE_NO_WINDOW);
                c
            }
            #[cfg(not(target_os = "windows"))]
            {
                let wrapped = format!(
                    "{trimmed_cmd}\n__zeta_rc=$?\nprintf '\\n{cwd_sentinel}%s\\n' \"$(pwd)\"\nexit $__zeta_rc"
                );
                let mut c = silent_command("sh");
                c.args(["-c", &wrapped]);
                c
            }
        };

        proc_cmd
            .current_dir(&initial_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = proc_cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn shell: {e}"))?;

        let pid = child.id();
        if let Ok(mut map) = terminal_pids().lock() {
            map.insert(session_id.clone(), pid);
        }

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let app_out = app.clone();
        let sid_out = session_id.clone();
        let sentinel_owned = cwd_sentinel.to_string();
        let out_handle = std::thread::spawn(move || -> Option<String> {
            let mut captured_cwd: Option<String> = None;
            if let Some(stream) = stdout {
                let reader = BufReader::new(stream);
                for line in reader.lines().map_while(Result::ok) {
                    if let Some(rest) = line.strip_prefix(&sentinel_owned) {
                        let next = rest.trim().to_string();
                        if !next.is_empty() {
                            captured_cwd = Some(next);
                        }
                        continue;
                    }
                    let _ = app_out.emit(
                        "terminal-output",
                        TerminalOutputEvent {
                            session_id: sid_out.clone(),
                            stream: "stdout".to_string(),
                            text: line,
                        },
                    );
                }
            }
            captured_cwd
        });

        let app_err = app.clone();
        let sid_err = session_id.clone();
        let err_handle = std::thread::spawn(move || {
            if let Some(stream) = stderr {
                let reader = BufReader::new(stream);
                for line in reader.lines().map_while(Result::ok) {
                    let _ = app_err.emit(
                        "terminal-output",
                        TerminalOutputEvent {
                            session_id: sid_err.clone(),
                            stream: "stderr".to_string(),
                            text: line,
                        },
                    );
                }
            }
        });

        let status = child.wait();
        let next_cwd = out_handle.join().ok().flatten().unwrap_or(initial_cwd_str);
        let _ = err_handle.join();

        if let Ok(mut map) = terminal_pids().lock() {
            map.remove(&session_id);
        }

        let exit_code = status.ok().and_then(|s| s.code()).unwrap_or(-1);
        let duration_ms = start.elapsed().as_millis() as u64;

        let _ = app.emit(
            "terminal-exit",
            TerminalExitEvent {
                session_id,
                exit_code,
                cwd: next_cwd.clone(),
                duration_ms,
            },
        );

        Ok(TerminalExecResult {
            exit_code,
            cwd: next_cwd,
            duration_ms,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Terminates a running integrated terminal command and its child process tree.
#[tauri::command]
async fn terminal_kill(session_id: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pid_opt = terminal_pids()
            .lock()
            .ok()
            .and_then(|mut map| map.remove(&session_id));

        let Some(pid) = pid_opt else {
            return Ok(false);
        };

        #[cfg(target_os = "windows")]
        {
            let mut cmd = silent_command("taskkill");
            cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
                .creation_flags(CREATE_NO_WINDOW);
            let _ = cmd.output();
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = silent_command("kill")
                .args(["-TERM", &pid.to_string()])
                .output();
        }

        Ok(true)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalCompletion {
    value: String,
    label: String,
    kind: String, // "dir" | "file" | "command" | "script"
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalCompleteResponse {
    replace_from: usize,
    items: Vec<TerminalCompletion>,
}

fn collect_path_executables(prefix_lower: &str, out: &mut Vec<TerminalCompletion>) {
    let mut seen = std::collections::HashSet::<String>::new();
    let builtins = [
        "cd", "ls", "dir", "pwd", "clear", "cls", "cat", "echo", "mkdir", "rm", "cp", "mv",
        "git", "bun", "npm", "npx", "pnpm", "node", "cargo", "rustc", "gh", "code", "python",
        "uv", "uvx", "docker", "curl", "rg", "find",
    ];
    for b in builtins {
        if prefix_lower.is_empty() || b.starts_with(prefix_lower) {
            if seen.insert(b.to_string()) {
                out.push(TerminalCompletion {
                    value: b.to_string(),
                    label: b.to_string(),
                    kind: "command".to_string(),
                });
            }
        }
    }

    if let Some(path_os) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_os) {
            let Ok(rd) = std::fs::read_dir(&dir) else {
                continue;
            };
            for entry in rd.flatten() {
                let raw_name = entry.file_name().to_string_lossy().to_string();
                let lower = raw_name.to_lowercase();
                #[cfg(target_os = "windows")]
                let stem = {
                    if let Some(s) = lower
                        .strip_suffix(".exe")
                        .or_else(|| lower.strip_suffix(".cmd"))
                        .or_else(|| lower.strip_suffix(".bat"))
                        .or_else(|| lower.strip_suffix(".ps1"))
                    {
                        s.to_string()
                    } else {
                        continue;
                    }
                };
                #[cfg(not(target_os = "windows"))]
                let stem = lower;

                if !prefix_lower.is_empty() && !stem.starts_with(prefix_lower) {
                    continue;
                }
                if seen.insert(stem.clone()) {
                    out.push(TerminalCompletion {
                        value: stem.clone(),
                        label: stem,
                        kind: "command".to_string(),
                    });
                }
                if out.len() >= 40 {
                    return;
                }
            }
        }
    }
}

fn collect_package_scripts(base_dir: &Path, prefix_lower: &str, out: &mut Vec<TerminalCompletion>) {
    let pkg_path = base_dir.join("package.json");
    let Ok(raw) = std::fs::read_to_string(pkg_path) else {
        return;
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };
    if let Some(scripts) = val.get("scripts").and_then(|s| s.as_object()) {
        for name in scripts.keys() {
            if prefix_lower.is_empty() || name.to_lowercase().starts_with(prefix_lower) {
                out.push(TerminalCompletion {
                    value: name.clone(),
                    label: name.clone(),
                    kind: "script".to_string(),
                });
            }
        }
    }
}

fn collect_fs_entries(
    base_dir: &Path,
    prefix: &str,
    dirs_only: bool,
    out: &mut Vec<TerminalCompletion>,
) {
    let normalized = prefix.replace('\\', "/");
    let (dir_part, name_prefix) = match normalized.rfind('/') {
        Some(idx) => (&normalized[..=idx], &normalized[idx + 1..]),
        None => ("", normalized.as_str()),
    };

    let search_dir = if dir_part.is_empty() {
        base_dir.to_path_buf()
    } else {
        base_dir.join(dir_part)
    };

    if !search_dir.is_dir() {
        return;
    }

    let needle = name_prefix.to_lowercase();
    let Ok(read_dir) = std::fs::read_dir(&search_dir) else {
        return;
    };

    for entry in read_dir.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !needle.is_empty() && !name.to_lowercase().starts_with(&needle) {
            continue;
        }
        let is_dir = entry.metadata().map(|m| m.is_dir()).unwrap_or(false);
        if dirs_only && !is_dir {
            continue;
        }
        let suffix = if is_dir { "/" } else { "" };
        let raw_val = format!("{dir_part}{name}{suffix}");
        let value = if raw_val.contains(' ') {
            format!("\"{raw_val}\"")
        } else {
            raw_val
        };
        out.push(TerminalCompletion {
            value,
            label: format!("{name}{suffix}"),
            kind: if is_dir { "dir" } else { "file" }.to_string(),
        });
    }
}

/// Real shell-style Tab completion for commands (PATH + builtins), subcommands,
/// `package.json` scripts, and filesystem paths in `cwd`.
#[tauri::command]
async fn terminal_complete(cwd: String, input: String) -> Result<TerminalCompleteResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if cwd.trim().is_empty() {
            std::env::current_dir().map_err(|e| format!("Cannot resolve cwd: {e}"))?
        } else {
            PathBuf::from(&cwd)
        };

        let trailing_space = input.ends_with(' ');
        let parts: Vec<&str> = input.split_whitespace().collect();
        let last_token = if trailing_space {
            ""
        } else {
            parts.last().copied().unwrap_or("")
        };
        let replace_from = if trailing_space {
            input.len()
        } else {
            input.rfind(' ').map(|i| i + 1).unwrap_or(0)
        };
        let clean_token = last_token.trim_start_matches(['"', '\'']);
        let token_lower = clean_token.to_lowercase();

        let mut items: Vec<TerminalCompletion> = Vec::new();

        // 1. First word (command completion or ./local path)
        if parts.is_empty() || (parts.len() == 1 && !trailing_space) {
            if clean_token.starts_with("./")
                || clean_token.starts_with(".\\")
                || clean_token.starts_with("../")
                || clean_token.contains('/')
                || clean_token.contains('\\')
            {
                collect_fs_entries(&base_dir, clean_token, false, &mut items);
            } else {
                collect_path_executables(&token_lower, &mut items);
            }
        } else {
            let cmd = parts[0].to_lowercase();
            let arg_index = if trailing_space {
                parts.len()
            } else {
                parts.len() - 1
            };

            // 2. `bun run <script>` / `npm run <script>` / `pnpm run <script>`
            if arg_index == 2
                && matches!(cmd.as_str(), "bun" | "npm" | "pnpm")
                && parts.get(1).map(|s| s.eq_ignore_ascii_case("run")).unwrap_or(false)
            {
                collect_package_scripts(&base_dir, &token_lower, &mut items);
            }

            // 3. Common developer CLI subcommands on first argument
            if arg_index == 1 {
                let subcommands: &[&str] = match cmd.as_str() {
                    "git" => &[
                        "status", "diff", "add", "commit", "push", "pull", "checkout", "switch",
                        "branch", "log", "stash", "fetch", "merge", "rebase", "reset", "worktree",
                    ],
                    "bun" => &["run", "test", "install", "add", "remove", "build", "dev", "x"],
                    "cargo" => &["check", "build", "test", "run", "clippy", "fmt", "add", "clean"],
                    "gh" => &["pr", "issue", "repo", "auth", "release", "run", "workflow"],
                    "npm" => &["run", "install", "test", "ci", "exec"],
                    _ => &[],
                };
                for sub in subcommands {
                    if token_lower.is_empty() || sub.starts_with(&token_lower) {
                        items.push(TerminalCompletion {
                            value: (*sub).to_string(),
                            label: (*sub).to_string(),
                            kind: "command".to_string(),
                        });
                    }
                }
            }

            // 4. Filesystem path completion for ANY command
            let dirs_only = matches!(cmd.as_str(), "cd" | "pushd" | "rmdir");
            if items.is_empty() || dirs_only || clean_token.contains('/') || clean_token.contains('\\') {
                collect_fs_entries(&base_dir, clean_token, dirs_only, &mut items);
            }
        }

        items.sort_by(|a, b| {
            let rank = |k: &str| match k {
                "script" => 0,
                "command" => 1,
                "dir" => 2,
                _ => 3,
            };
            rank(&a.kind)
                .cmp(&rank(&b.kind))
                .then_with(|| a.label.to_lowercase().cmp(&b.label.to_lowercase()))
        });
        items.truncate(24);

        Ok(TerminalCompleteResponse {
            replace_from,
            items,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectFileEntry {
    name: String,
    relative_path: String,
    is_dir: bool,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectFileContent {
    relative_path: String,
    content: String,
    truncated: bool,
    is_binary: bool,
    size: u64,
    line_count: usize,
}

fn should_skip_dir(name: &str) -> bool {
    matches!(
        name,
        ".git" | "node_modules" | "target" | "dist" | ".next" | ".turbo" | "__pycache__" | ".venv"
    )
}

/// Lists files and subdirectories inside a canonicalized project folder (safe against traversal).
#[tauri::command]
async fn list_project_files(
    repo_path: String,
    sub_path: Option<String>,
) -> Result<Vec<ProjectFileEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = Path::new(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid project path: {e}"))?;

        let target = match sub_path {
            Some(ref rel) if !rel.trim().is_empty() => root
                .join(rel.trim())
                .canonicalize()
                .map_err(|e| format!("Invalid sub-path: {e}"))?,
            _ => root.clone(),
        };

        if !target.starts_with(&root) {
            return Err("Access denied: path outside project root".to_string());
        }
        if !target.is_dir() {
            return Err("Target path is not a directory".to_string());
        }

        let mut entries = Vec::new();
        let read_dir = std::fs::read_dir(&target)
            .map_err(|e| format!("Failed to read directory: {e}"))?;

        for entry in read_dir.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let path = entry.path();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let is_dir = meta.is_dir();
            if is_dir && should_skip_dir(&name) {
                continue;
            }
            let rel = path
                .strip_prefix(&root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");

            entries.push(ProjectFileEntry {
                name,
                relative_path: rel,
                is_dir,
                size: if is_dir { 0 } else { meta.len() },
            });
        }

        entries.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(entries)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Reads a UTF-8 project file (capped at 256 KiB) with strict project-root traversal protection.
#[tauri::command]
async fn read_project_file(
    repo_path: String,
    relative_path: String,
) -> Result<ProjectFileContent, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = Path::new(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid project path: {e}"))?;
        let target = root
            .join(&relative_path)
            .canonicalize()
            .map_err(|e| format!("Invalid file path: {e}"))?;

        if !target.starts_with(&root) {
            return Err("Access denied: file outside project root".to_string());
        }
        if !target.is_file() {
            return Err("Target is not a regular file".to_string());
        }

        let meta = std::fs::metadata(&target).map_err(|e| format!("Cannot stat file: {e}"))?;
        let size = meta.len();
        const MAX_BYTES: usize = 256 * 1024;

        let file = std::fs::File::open(&target).map_err(|e| format!("Cannot open file: {e}"))?;
        let mut buf = Vec::with_capacity((size as usize).min(MAX_BYTES));
        file.take(MAX_BYTES as u64)
            .read_to_end(&mut buf)
            .map_err(|e| format!("Cannot read file: {e}"))?;

        let sample_len = buf.len().min(8192);
        let is_binary = buf[..sample_len].contains(&0);
        if is_binary {
            return Ok(ProjectFileContent {
                relative_path,
                content: String::new(),
                truncated: false,
                is_binary: true,
                size,
                line_count: 0,
            });
        }

        let content = String::from_utf8_lossy(&buf).to_string();
        let line_count = content.lines().count();

        Ok(ProjectFileContent {
            relative_path,
            content,
            truncated: size > MAX_BYTES as u64,
            is_binary: false,
            size,
            line_count,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitHubPullRequest {
    number: u64,
    title: String,
    state: String,
    author: String,
    head_ref_name: String,
    base_ref_name: String,
    url: String,
    updated_at: String,
    is_draft: bool,
    review_decision: String,
    additions: u64,
    deletions: u64,
    labels: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitHubIssue {
    number: u64,
    title: String,
    state: String,
    author: String,
    url: String,
    updated_at: String,
    labels: Vec<String>,
    comments_count: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitHubListResponse<T> {
    ok: bool,
    error_kind: Option<String>,
    message: Option<String>,
    items: Vec<T>,
}

fn classify_gh_error(stderr: &str) -> (&'static str, String) {
    let lower = stderr.to_lowercase();
    if lower.contains("gh auth login") || lower.contains("not logged into") || lower.contains("authentication") {
        (
            "not_authenticated",
            "GitHub CLI is not authenticated. Run `gh auth login` in the integrated terminal.".to_string(),
        )
    } else if lower.contains("not a git repository")
        || lower.contains("none of the git remotes")
        || lower.contains("no git remotes")
        || lower.contains("could not resolve to a repository")
    {
        (
            "no_remote",
            "No GitHub remote found for this project folder.".to_string(),
        )
    } else {
        let msg = stderr.trim();
        (
            "gh_error",
            if msg.is_empty() {
                "GitHub CLI command failed.".to_string()
            } else {
                msg.to_string()
            },
        )
    }
}

fn run_gh_command(repo_path: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = silent_command("gh");
    cmd.args(args).current_dir(repo_path);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map_err(|e| e.to_string())
}

/// Lists Pull Requests for the active repository via the local `gh` CLI.
#[tauri::command]
async fn list_github_prs(
    repo_path: String,
    state: Option<String>,
) -> Result<GitHubListResponse<GitHubPullRequest>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !check_executable_on_path("gh") {
            return Ok(GitHubListResponse {
                ok: false,
                error_kind: Some("gh_missing".to_string()),
                message: Some(
                    "GitHub CLI (`gh`) is not installed. Install it via `winget install GitHub.cli`."
                        .to_string(),
                ),
                items: Vec::new(),
            });
        }

        let pr_state = match state.as_deref() {
            Some("all") => "all",
            Some("closed") => "closed",
            Some("merged") => "merged",
            _ => "open",
        };

        let output = match run_gh_command(
            &repo_path,
            &[
                "pr",
                "list",
                "--state",
                pr_state,
                "--limit",
                "30",
                "--json",
                "number,title,state,author,headRefName,baseRefName,url,updatedAt,isDraft,reviewDecision,additions,deletions,labels",
            ],
        ) {
            Ok(out) => out,
            Err(e) => {
                return Ok(GitHubListResponse {
                    ok: false,
                    error_kind: Some("gh_error".to_string()),
                    message: Some(format!("Failed to invoke gh: {e}")),
                    items: Vec::new(),
                });
            }
        };

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).to_string();
            let (kind, msg) = classify_gh_error(&stderr);
            return Ok(GitHubListResponse {
                ok: false,
                error_kind: Some(kind.to_string()),
                message: Some(msg),
                items: Vec::new(),
            });
        }

        let raw: Vec<serde_json::Value> = serde_json::from_slice(&output.stdout).unwrap_or_default();
        let items = raw
            .into_iter()
            .map(|v| {
                let labels = v
                    .get("labels")
                    .and_then(|l| l.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|item| item.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                            .collect()
                    })
                    .unwrap_or_default();

                GitHubPullRequest {
                    number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
                    title: v.get("title").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    state: v.get("state").and_then(|s| s.as_str()).unwrap_or("OPEN").to_string(),
                    author: v
                        .get("author")
                        .and_then(|a| a.get("login"))
                        .and_then(|s| s.as_str())
                        .unwrap_or("unknown")
                        .to_string(),
                    head_ref_name: v.get("headRefName").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    base_ref_name: v.get("baseRefName").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    url: v.get("url").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    updated_at: v.get("updatedAt").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    is_draft: v.get("isDraft").and_then(|b| b.as_bool()).unwrap_or(false),
                    review_decision: v
                        .get("reviewDecision")
                        .and_then(|s| s.as_str())
                        .unwrap_or("")
                        .to_string(),
                    additions: v.get("additions").and_then(|n| n.as_u64()).unwrap_or(0),
                    deletions: v.get("deletions").and_then(|n| n.as_u64()).unwrap_or(0),
                    labels,
                }
            })
            .collect();

        Ok(GitHubListResponse {
            ok: true,
            error_kind: None,
            message: None,
            items,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Lists Issues for the active repository via the local `gh` CLI.
#[tauri::command]
async fn list_github_issues(
    repo_path: String,
    state: Option<String>,
) -> Result<GitHubListResponse<GitHubIssue>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !check_executable_on_path("gh") {
            return Ok(GitHubListResponse {
                ok: false,
                error_kind: Some("gh_missing".to_string()),
                message: Some(
                    "GitHub CLI (`gh`) is not installed. Install it via `winget install GitHub.cli`."
                        .to_string(),
                ),
                items: Vec::new(),
            });
        }

        let issue_state = match state.as_deref() {
            Some("all") => "all",
            Some("closed") => "closed",
            _ => "open",
        };

        let output = match run_gh_command(
            &repo_path,
            &[
                "issue",
                "list",
                "--state",
                issue_state,
                "--limit",
                "30",
                "--json",
                "number,title,state,author,url,updatedAt,labels,comments",
            ],
        ) {
            Ok(out) => out,
            Err(e) => {
                return Ok(GitHubListResponse {
                    ok: false,
                    error_kind: Some("gh_error".to_string()),
                    message: Some(format!("Failed to invoke gh: {e}")),
                    items: Vec::new(),
                });
            }
        };

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).to_string();
            let (kind, msg) = classify_gh_error(&stderr);
            return Ok(GitHubListResponse {
                ok: false,
                error_kind: Some(kind.to_string()),
                message: Some(msg),
                items: Vec::new(),
            });
        }

        let raw: Vec<serde_json::Value> = serde_json::from_slice(&output.stdout).unwrap_or_default();
        let items = raw
            .into_iter()
            .map(|v| {
                let labels = v
                    .get("labels")
                    .and_then(|l| l.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|item| item.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                            .collect()
                    })
                    .unwrap_or_default();
                let comments_count = v
                    .get("comments")
                    .and_then(|c| c.as_array())
                    .map(|a| a.len() as u64)
                    .unwrap_or(0);

                GitHubIssue {
                    number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
                    title: v.get("title").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    state: v.get("state").and_then(|s| s.as_str()).unwrap_or("OPEN").to_string(),
                    author: v
                        .get("author")
                        .and_then(|a| a.get("login"))
                        .and_then(|s| s.as_str())
                        .unwrap_or("unknown")
                        .to_string(),
                    url: v.get("url").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    updated_at: v.get("updatedAt").and_then(|s| s.as_str()).unwrap_or("").to_string(),
                    labels,
                    comments_count,
                }
            })
            .collect();

        Ok(GitHubListResponse {
            ok: true,
            error_kind: None,
            message: None,
            items,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Checks out a GitHub Pull Request branch locally via `gh pr checkout`.
#[tauri::command]
async fn checkout_github_pr(repo_path: String, pr_number: u64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let num_str = pr_number.to_string();
        let output = run_gh_command(&repo_path, &["pr", "checkout", &num_str])
            .map_err(|e| format!("Failed to invoke gh: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                format!("gh pr checkout #{pr_number} failed")
            } else {
                stderr
            });
        }

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Ok(if stdout.is_empty() {
            format!("Checked out PR #{pr_number}")
        } else {
            stdout
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitCommitInfo {
    hash: String,
    message: String,
    author: String,
    relative_date: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitStatusSummary {
    branch: String,
    ahead: u32,
    behind: u32,
    changed_count: usize,
    recent_commits: Vec<GitCommitInfo>,
}

fn run_git_cmd(repo_path: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = silent_command("git");
    cmd.args(args).current_dir(repo_path);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map_err(|e| format!("Failed to run git: {e}"))
}

/// Returns branch, ahead/behind counts, dirty file count, and the 12 most recent commits.
#[tauri::command]
async fn get_git_status_summary(repo_path: String) -> Result<GitStatusSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let branch = run_git_cmd(&repo_path, &["rev-parse", "--abbrev-ref", "HEAD"])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "detached".to_string());

        let (ahead, behind) = run_git_cmd(
            &repo_path,
            &["rev-list", "--left-right", "--count", "HEAD...@{u}"],
        )
        .ok()
        .filter(|o| o.status.success())
        .map(|o| {
            let text = String::from_utf8_lossy(&o.stdout);
            let parts: Vec<&str> = text.split_whitespace().collect();
            let a = parts.first().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
            let b = parts.get(1).and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
            (a, b)
        })
        .unwrap_or((0, 0));

        let changed_count = run_git_cmd(&repo_path, &["status", "--porcelain"])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .lines()
                    .filter(|l| !l.trim().is_empty())
                    .count()
            })
            .unwrap_or(0);

        let recent_commits = run_git_cmd(
            &repo_path,
            &["log", "-n", "12", "--pretty=format:%h%x1f%s%x1f%an%x1f%ar"],
        )
        .ok()
        .filter(|o| o.status.success())
        .map(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .filter_map(|line| {
                    let mut parts = line.split('\x1f');
                    let hash = parts.next()?.trim().to_string();
                    let message = parts.next()?.trim().to_string();
                    let author = parts.next()?.trim().to_string();
                    let relative_date = parts.next().unwrap_or("").trim().to_string();
                    if hash.is_empty() {
                        return None;
                    }
                    Some(GitCommitInfo {
                        hash,
                        message,
                        author,
                        relative_date,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

        Ok(GitStatusSummary {
            branch,
            ahead,
            behind,
            changed_count,
            recent_commits,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Stages all changes (`git add -A`), creates a commit, and optionally pushes to remote.
#[tauri::command]
async fn git_commit_all(repo_path: String, message: String, push: bool) -> Result<String, String> {
    let trimmed = message.trim().to_string();
    if trimmed.is_empty() {
        return Err("Commit message cannot be empty.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let add_out = run_git_cmd(&repo_path, &["add", "-A"])?;
        if !add_out.status.success() {
            return Err(String::from_utf8_lossy(&add_out.stderr).trim().to_string());
        }

        let commit_out = run_git_cmd(&repo_path, &["commit", "-m", &trimmed])?;
        if !commit_out.status.success() {
            let err = String::from_utf8_lossy(&commit_out.stderr).trim().to_string();
            let out = String::from_utf8_lossy(&commit_out.stdout).trim().to_string();
            return Err(if !err.is_empty() { err } else { out });
        }

        let mut summary = String::from_utf8_lossy(&commit_out.stdout)
            .lines()
            .next()
            .unwrap_or("Committed changes")
            .trim()
            .to_string();

        if push {
            let push_out = run_git_cmd(&repo_path, &["push"])?;
            if !push_out.status.success() {
                let err = String::from_utf8_lossy(&push_out.stderr).trim().to_string();
                return Err(format!("Committed locally, but push failed: {err}"));
            }
            summary.push_str(" • Pushed to remote");
        }

        Ok(summary)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub file: String,
    pub line: usize,
    pub column: usize,
    pub text: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPort {
    pub port: u16,
    pub url: String,
    pub label: String,
}

/// Atomically writes UTF-8 content to a file strictly inside `repo_path` (with traversal protection).
#[tauri::command]
async fn write_project_file(
    repo_path: String,
    relative_path: String,
    content: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = relative_path.trim().replace('\\', "/");
        if trimmed.is_empty() || trimmed.starts_with('/') || trimmed.contains(':') {
            return Err("Invalid relative file path".to_string());
        }
        let rel = Path::new(&trimmed);
        for comp in rel.components() {
            if matches!(
                comp,
                std::path::Component::ParentDir
                    | std::path::Component::RootDir
                    | std::path::Component::Prefix(_)
            ) {
                return Err("Access denied: path traversal is not allowed".to_string());
            }
        }

        let root = PathBuf::from(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid project root: {e}"))?;
        let candidate = root.join(rel);

        let target = if candidate.exists() {
            let canon = candidate
                .canonicalize()
                .map_err(|e| format!("Invalid target path: {e}"))?;
            if !canon.starts_with(&root) {
                return Err("Access denied: file outside project root".to_string());
            }
            if canon.is_dir() {
                return Err("Target path is a directory".to_string());
            }
            canon
        } else {
            let parent = candidate
                .parent()
                .ok_or_else(|| "Target file has no parent directory".to_string())?;
            let canon_parent = parent
                .canonicalize()
                .map_err(|e| format!("Parent directory does not exist: {e}"))?;
            if !canon_parent.starts_with(&root) {
                return Err("Access denied: parent outside project root".to_string());
            }
            let file_name = candidate
                .file_name()
                .ok_or_else(|| "Invalid file name".to_string())?;
            canon_parent.join(file_name)
        };

        let parent_dir = target
            .parent()
            .ok_or_else(|| "Target file has no parent directory".to_string())?;
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let tmp_path = parent_dir.join(format!(
            ".zetacode-tmp-{}-{stamp}",
            std::process::id()
        ));

        {
            let mut tmp_file = std::fs::File::create(&tmp_path)
                .map_err(|e| format!("Cannot create temporary file: {e}"))?;
            if let Err(e) = tmp_file.write_all(content.as_bytes()).and_then(|_| tmp_file.sync_all()) {
                let _ = std::fs::remove_file(&tmp_path);
                return Err(format!("Cannot write file: {e}"));
            }
        }

        if let Err(e) = std::fs::rename(&tmp_path, &target) {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(format!("Cannot replace target file: {e}"));
        }

        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

fn should_skip_search_dir(name: &str) -> bool {
    matches!(
        name,
        ".git" | "node_modules" | "target" | "dist" | ".next" | ".venv" | ".turbo" | "coverage"
    )
}

fn search_project_files_fallback(
    root: &Path,
    query: &str,
    case_sensitive: bool,
    max_matches: usize,
) -> Vec<SearchMatch> {
    let mut results = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };

    while let Some(dir) = stack.pop() {
        if results.len() >= max_matches {
            break;
        }
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(_) => continue,
        };
        let mut children: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        children.sort();

        for path in children {
            if results.len() >= max_matches {
                break;
            }
            let file_name = match path.file_name().and_then(|n| n.to_str()) {
                Some(n) => n,
                None => continue,
            };
            let meta = match std::fs::symlink_metadata(&path) {
                Ok(m) => m,
                Err(_) => continue,
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                if !should_skip_search_dir(file_name) {
                    stack.push(path);
                }
                continue;
            }
            if !meta.is_file() || meta.len() > 512 * 1024 {
                continue;
            }

            let bytes = match std::fs::read(&path) {
                Ok(b) => b,
                Err(_) => continue,
            };
            let sample = &bytes[..bytes.len().min(4096)];
            if sample.contains(&0) {
                continue;
            }
            let content = String::from_utf8_lossy(&bytes);
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");

            for (idx, line) in content.lines().enumerate() {
                let col_byte = if case_sensitive {
                    line.find(&needle)
                } else {
                    line.to_lowercase().find(&needle)
                };
                if let Some(pos) = col_byte {
                    let preview: String = line.trim().chars().take(240).collect();
                    results.push(SearchMatch {
                        file: rel.clone(),
                        line: idx + 1,
                        column: pos + 1,
                        text: preview,
                    });
                    if results.len() >= max_matches {
                        break;
                    }
                }
            }
        }
    }

    results
}

/// Searches project files via `rg --json` when available, with a pure-Rust recursive fallback.
#[tauri::command]
async fn search_project_files(
    repo_path: String,
    query: String,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        const MAX_MATCHES: usize = 150;
        let trimmed_query = query.trim();
        if trimmed_query.is_empty() {
            return Ok(Vec::new());
        }

        let root = PathBuf::from(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid project root: {e}"))?;

        let mut cmd = silent_command("rg");
        cmd.args([
            "--json",
            "--fixed-strings",
            "--max-count",
            "30",
            "--max-filesize",
            "512K",
            "--glob",
            "!.git/**",
            "--glob",
            "!node_modules/**",
            "--glob",
            "!target/**",
            "--glob",
            "!dist/**",
            "--glob",
            "!.next/**",
            "--glob",
            "!.venv/**",
        ]);
        if !case_sensitive {
            cmd.arg("-i");
        }
        cmd.arg("--").arg(trimmed_query).arg(".").current_dir(&root);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        match cmd.output() {
            Ok(out) => {
                // rg returns exit code 0 (matches), 1 (no matches), 2 (error)
                if out.status.code() == Some(2) && out.stdout.is_empty() {
                    return Ok(search_project_files_fallback(
                        &root,
                        trimmed_query,
                        case_sensitive,
                        MAX_MATCHES,
                    ));
                }
                let stdout = String::from_utf8_lossy(&out.stdout);
                let mut matches = Vec::new();
                for line in stdout.lines() {
                    if matches.len() >= MAX_MATCHES {
                        break;
                    }
                    let val: serde_json::Value = match serde_json::from_str(line) {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    if val.get("type").and_then(|v| v.as_str()) != Some("match") {
                        continue;
                    }
                    let data = match val.get("data") {
                        Some(d) => d,
                        None => continue,
                    };
                    let raw_path = data
                        .get("path")
                        .and_then(|p| p.get("text"))
                        .and_then(|t| t.as_str())
                        .unwrap_or("");
                    let file = raw_path
                        .trim_start_matches("./")
                        .trim_start_matches(".\\")
                        .replace('\\', "/");
                    let line_no = data
                        .get("line_number")
                        .and_then(|n| n.as_u64())
                        .unwrap_or(1) as usize;
                    let col_no = data
                        .get("submatches")
                        .and_then(|s| s.as_array())
                        .and_then(|arr| arr.first())
                        .and_then(|m| m.get("start"))
                        .and_then(|s| s.as_u64())
                        .map(|s| s as usize + 1)
                        .unwrap_or(1);
                    let raw_text = data
                        .get("lines")
                        .and_then(|l| l.get("text"))
                        .and_then(|t| t.as_str())
                        .unwrap_or("");
                    let text: String = raw_text.trim().chars().take(240).collect();
                    if !file.is_empty() {
                        matches.push(SearchMatch {
                            file,
                            line: line_no,
                            column: col_no,
                            text,
                        });
                    }
                }
                Ok(matches)
            }
            Err(_) => Ok(search_project_files_fallback(
                &root,
                trimmed_query,
                case_sensitive,
                MAX_MATCHES,
            )),
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Probes common local development ports in parallel with a short timeout to detect live dev servers.
#[tauri::command]
async fn detect_local_ports() -> Result<Vec<LocalPort>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        const TARGETS: &[(u16, &str)] = &[
            (1420, "Tauri / Vite"),
            (3000, "Dev Server"),
            (3001, "Dev Server"),
            (3774, "ZetaDaemon"),
            (4173, "Vite Preview"),
            (4200, "Angular"),
            (5173, "Vite"),
            (5174, "Vite"),
            (8000, "Python / API"),
            (8080, "HTTP Server"),
            (8787, "Worker"),
            (9876, "Local Server"),
        ];

        let timeout = Duration::from_millis(120);
        let found: Mutex<Vec<LocalPort>> = Mutex::new(Vec::new());

        std::thread::scope(|s| {
            for &(port, label) in TARGETS {
                let found_ref = &found;
                s.spawn(move || {
                    let v4 = SocketAddr::from(([127, 0, 0, 1], port));
                    let v6 = SocketAddr::from(([0, 0, 0, 0, 0, 0, 0, 1], port));
                    let open = TcpStream::connect_timeout(&v4, timeout).is_ok()
                        || TcpStream::connect_timeout(&v6, timeout).is_ok();
                    if open {
                        if let Ok(mut guard) = found_ref.lock() {
                            guard.push(LocalPort {
                                port,
                                url: format!("http://localhost:{port}"),
                                label: label.to_string(),
                            });
                        }
                    }
                });
            }
        });

        let mut list = found.into_inner().unwrap_or_default();
        list.sort_by_key(|p| p.port);
        Ok(list)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Creates a lightweight hidden Git snapshot (`git stash create`) without mutating the working tree.
#[tauri::command]
async fn create_git_checkpoint(repo_path: String, label: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;
        let root_str = root.to_string_lossy().to_string();

        let trimmed_label = label.trim();
        let out = if trimmed_label.is_empty() {
            run_git_cmd(&root_str, &["stash", "create"])?
        } else {
            run_git_cmd(&root_str, &["stash", "create", trimmed_label])?
        };

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                "Failed to create git checkpoint".to_string()
            } else {
                err
            });
        }

        let hash = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if hash.is_empty() {
            return Err("Nothing to checkpoint (working tree is clean)".to_string());
        }

        Ok(hash)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Restores a previously created Git checkpoint commit hash into the working tree.
#[tauri::command]
async fn restore_git_checkpoint(repo_path: String, hash: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = hash.trim();
        if trimmed.len() < 7
            || trimmed.len() > 40
            || !trimmed.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Err("Invalid checkpoint hash".to_string());
        }

        let root = PathBuf::from(&repo_path)
            .canonicalize()
            .map_err(|e| format!("Invalid repository path: {e}"))?;
        let root_str = root.to_string_lossy().to_string();

        let verify = run_git_cmd(&root_str, &["cat-file", "-t", trimmed])?;
        if !verify.status.success()
            || String::from_utf8_lossy(&verify.stdout).trim() != "commit"
        {
            return Err("Checkpoint commit not found in git object store".to_string());
        }

        // Discard tracked modifications before re-applying the checkpoint snapshot (preserves untracked files)
        let reset = run_git_cmd(&root_str, &["checkout", "--", "."])?;
        if !reset.status.success() {
            let err = String::from_utf8_lossy(&reset.stderr).trim().to_string();
            return Err(format!("Cannot prepare working tree for restore: {err}"));
        }

        let apply = run_git_cmd(&root_str, &["stash", "apply", trimmed])?;
        if !apply.status.success() {
            let err = String::from_utf8_lossy(&apply.stderr).trim().to_string();
            return Err(if err.is_empty() {
                "Failed to apply checkpoint snapshot".to_string()
            } else {
                err
            });
        }

        Ok(format!(
            "Restored checkpoint {}",
            &trimmed[..trimmed.len().min(7)]
        ))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Fires a non-blocking native OS toast notification using platform-native facilities (WinRT on Windows).
#[tauri::command]
async fn send_os_notification(title: String, body: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_title: String = title.trim().chars().take(120).collect();
        let safe_body: String = body.trim().chars().take(280).collect();
        if safe_title.is_empty() && safe_body.is_empty() {
            return Ok(());
        }

        #[cfg(target_os = "windows")]
        {
            // Pass title & body via environment variables so arbitrary characters can never inject PowerShell code.
            const PS_SCRIPT: &str = r#"
$ErrorActionPreference = 'SilentlyContinue'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastText02"><text id="1"></text><text id="2"></text></binding></visual></toast>')
$nodes = $xml.GetElementsByTagName('text')
$nodes.Item(0).AppendChild($xml.CreateTextNode($env:ZETA_NOTIF_TITLE)) | Out-Null
$nodes.Item(1).AppendChild($xml.CreateTextNode($env:ZETA_NOTIF_BODY)) | Out-Null
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('ZetaCode').Show($toast)
"#;
            let mut cmd = silent_command("powershell");
            cmd.args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", PS_SCRIPT])
                .env("ZETA_NOTIF_TITLE", &safe_title)
                .env("ZETA_NOTIF_BODY", &safe_body)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW);
            let _ = cmd.spawn();
        }

        #[cfg(target_os = "macos")]
        {
            let _ = silent_command("osascript")
                .args([
                    "-e",
                    "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run",
                    "--",
                    &safe_title,
                    &safe_body,
                ])
                .spawn();
        }

        #[cfg(target_os = "linux")]
        {
            let _ = silent_command("notify-send")
                .args(["--app-name=ZetaCode", &safe_title, &safe_body])
                .spawn();
        }

        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_url: String,
    pub release_notes: Option<String>,
    pub published_at: Option<String>,
    pub message: String,
}

fn parse_semver_tuple(raw: &str) -> Option<(u64, u64, u64)> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split('-').next().unwrap_or(clean);
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

/// Opens a canonicalized local project folder or file in the OS file explorer (Explorer / Finder / xdg-open).
#[tauri::command]
async fn show_in_explorer(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = PathBuf::from(path.trim())
            .canonicalize()
            .map_err(|e| format!("Invalid path: {e}"))?;
        let target_dir = if canonical.is_file() {
            canonical.parent().unwrap_or(&canonical).to_path_buf()
        } else {
            canonical
        };

        #[cfg(target_os = "windows")]
        {
            // Strip \\?\ verbatim prefix that Windows Explorer doesn't like
            let display = target_dir
                .to_string_lossy()
                .trim_start_matches(r"\\?\")
                .to_string();
            Command::new("explorer")
                .arg(&display)
                .spawn()
                .map_err(|e| format!("Cannot open Explorer: {e}"))?;
        }
        #[cfg(target_os = "macos")]
        {
            Command::new("open")
                .arg(&target_dir)
                .spawn()
                .map_err(|e| format!("Cannot open Finder: {e}"))?;
        }
        #[cfg(target_os = "linux")]
        {
            Command::new("xdg-open")
                .arg(&target_dir)
                .spawn()
                .map_err(|e| format!("Cannot open file manager: {e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Checks GitHub Releases for a newer ZetaCode version asynchronously without blocking the UI thread.
#[tauri::command]
async fn check_app_update() -> Result<AppUpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let current = env!("CARGO_PKG_VERSION").to_string();
        let releases_page = "https://github.com/bgrados31/ZetaCode/releases".to_string();

        let mut cmd = silent_command("curl");
        cmd.args([
            "-fsSL",
            "--max-time",
            "6",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            &format!("User-Agent: ZetaCode/{current}"),
            "https://api.github.com/repos/bgrados31/ZetaCode/releases/latest",
        ]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd.output().map_err(|e| format!("Failed to check updates: {e}"))?;
        if !out.status.success() {
            return Ok(AppUpdateInfo {
                current_version: current.clone(),
                latest_version: current,
                update_available: false,
                release_url: releases_page,
                release_notes: None,
                published_at: None,
                message: "You are on the latest available build (no published GitHub release yet)."
                    .to_string(),
            });
        }

        let body = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value =
            serde_json::from_str(&body).map_err(|e| format!("Invalid release metadata: {e}"))?;
        let tag = parsed
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or(&current)
            .trim_start_matches(['v', 'V'])
            .to_string();
        let release_url = parsed
            .get("html_url")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or(releases_page);
        let release_notes = parsed
            .get("body")
            .and_then(|v| v.as_str())
            .map(|s| s.chars().take(600).collect::<String>());
        let published_at = parsed
            .get("published_at")
            .and_then(|v| v.as_str())
            .map(str::to_string);

        let update_available = match (parse_semver_tuple(&current), parse_semver_tuple(&tag)) {
            (Some(cur), Some(lat)) => lat > cur,
            _ => tag != current,
        };

        let message = if update_available {
            format!("ZetaCode v{tag} is available (installed: v{current}).")
        } else {
            format!("ZetaCode v{current} is up to date.")
        };

        Ok(AppUpdateInfo {
            current_version: current,
            latest_version: tag,
            update_available,
            release_url,
            release_notes,
            published_at,
            message,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderUpdateInfo {
    pub id: String,
    pub display_name: String,
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub package_name: Option<String>,
}

fn fetch_npm_latest_version(pkg: &str) -> Option<String> {
    let url = format!("https://registry.npmjs.org/{pkg}/latest");
    let mut cmd = silent_command("curl");
    cmd.args(["-fsSL", "--max-time", "4", &url]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    val.get("version")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
}

fn extract_semver_from_output(raw: &str) -> Option<String> {
    for token in raw.split(|c: char| c.is_whitespace() || c == ',' || c == '(' || c == ')') {
        let clean = token.trim().trim_start_matches(['v', 'V']);
        if parse_semver_tuple(clean).is_some() {
            return Some(clean.split('-').next().unwrap_or(clean).to_string());
        }
    }
    None
}

/// Checks installed provider CLIs against their npm latest versions in parallel (non-blocking).
#[tauri::command]
async fn check_provider_updates() -> Result<Vec<ProviderUpdateInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        const PROVIDERS: &[(&str, &str, &[&str], &str)] = &[
            ("claude-code", "Claude Code", &["claude"], "@anthropic-ai/claude-code"),
            ("codex", "OpenAI Codex", &["codex"], "@openai/codex"),
            ("opencode", "OpenCode", &["opencode"], "opencode-ai"),
            ("gemini", "Gemini CLI", &["gemini"], "@google/gemini-cli"),
        ];

        let results: Mutex<Vec<ProviderUpdateInfo>> = Mutex::new(Vec::new());
        std::thread::scope(|s| {
            for &(id, display_name, bins, npm_pkg) in PROVIDERS {
                let res_ref = &results;
                s.spawn(move || {
                    let Some(sys_path) = find_executable_in_path(bins) else {
                        return;
                    };
                    let raw_ver = read_cli_version(&sys_path).unwrap_or_default();
                    let Some(current) = extract_semver_from_output(&raw_ver) else {
                        return;
                    };
                    let Some(latest) = fetch_npm_latest_version(npm_pkg) else {
                        return;
                    };
                    let update_available = match (
                        parse_semver_tuple(&current),
                        parse_semver_tuple(&latest),
                    ) {
                        (Some(c), Some(l)) => l > c,
                        _ => false,
                    };
                    if let Ok(mut guard) = res_ref.lock() {
                        guard.push(ProviderUpdateInfo {
                            id: id.to_string(),
                            display_name: display_name.to_string(),
                            current_version: current,
                            latest_version: latest,
                            update_available,
                            package_name: Some(npm_pkg.to_string()),
                        });
                    }
                });
            }
        });

        let mut list = results.into_inner().unwrap_or_default();
        list.sort_by(|a, b| a.display_name.cmp(&b.display_name));
        Ok(list)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Updates an installed provider CLI package asynchronously via npm.
#[tauri::command]
async fn update_provider_cli(provider_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pkg = match provider_id.as_str() {
            "claude" | "claude-code" => "@anthropic-ai/claude-code@latest",
            "codex" => "@openai/codex@latest",
            "opencode" => "opencode-ai@latest",
            "gemini" => "@google/gemini-cli@latest",
            _ => return Err(format!("Automatic update is not configured for {provider_id}")),
        };

        #[cfg(target_os = "windows")]
        let mut cmd = {
            let mut c = silent_command("cmd");
            c.args(["/C", "npm", "install", "-g", pkg])
                .creation_flags(CREATE_NO_WINDOW);
            c
        };
        #[cfg(not(target_os = "windows"))]
        let mut cmd = {
            let mut c = silent_command("npm");
            c.args(["install", "-g", pkg]);
            c
        };

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to run npm update: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Failed to update {pkg}")
            } else {
                err
            });
        }
        Ok(format!("Updated {pkg}"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAuthStatus {
    pub installed: bool,
    pub authenticated: bool,
    pub username: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubRepoItem {
    pub name_with_owner: String,
    pub name: String,
    pub description: Option<String>,
    pub is_private: bool,
    pub updated_at: Option<String>,
    pub url: String,
    pub primary_language: Option<String>,
    pub default_branch: Option<String>,
}

/// Checks whether GitHub CLI (`gh`) is installed and signed in, returning the active username.
#[tauri::command]
async fn get_github_auth_status() -> Result<GitHubAuthStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = match silent_command("gh").args(["auth", "status"]).output() {
            Ok(o) => o,
            Err(_) => {
                return Ok(GitHubAuthStatus {
                    installed: false,
                    authenticated: false,
                    username: None,
                });
            }
        };

        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        let authenticated = out.status.success();
        let mut username: Option<String> = None;

        for line in combined.lines() {
            let trimmed = line.trim();
            if let Some(idx) = trimmed.find(" account ") {
                let rest = &trimmed[idx + " account ".len()..];
                if let Some(user) = rest.split_whitespace().next() {
                    let clean = user.trim_matches(|c: char| !c.is_alphanumeric() && c != '-' && c != '_');
                    if !clean.is_empty() {
                        username = Some(clean.to_string());
                        break;
                    }
                }
            } else if let Some(idx) = trimmed.find(" as ") {
                let rest = &trimmed[idx + " as ".len()..];
                if let Some(user) = rest.split_whitespace().next() {
                    let clean = user.trim_matches(|c: char| !c.is_alphanumeric() && c != '-' && c != '_');
                    if !clean.is_empty() {
                        username = Some(clean.to_string());
                        break;
                    }
                }
            }
        }

        Ok(GitHubAuthStatus {
            installed: true,
            authenticated,
            username,
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Lists the signed-in user's GitHub repositories via `gh repo list`.
#[tauri::command]
async fn list_github_repos(limit: Option<u32>) -> Result<Vec<GitHubRepoItem>, String> {
    let lim = limit.unwrap_or(50).clamp(1, 200);
    tauri::async_runtime::spawn_blocking(move || {
        let out = silent_command("gh")
            .args([
                "repo",
                "list",
                "--limit",
                &lim.to_string(),
                "--json",
                "nameWithOwner,name,description,isPrivate,updatedAt,url,primaryLanguage,defaultBranchRef",
            ])
            .output()
            .map_err(|e| format!("GitHub CLI (`gh`) not available: {e}"))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                "Not signed in to GitHub CLI".to_string()
            } else {
                err
            });
        }

        let raw = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Failed to parse GitHub repos JSON: {e}"))?;

        let mut repos = Vec::new();
        if let Some(arr) = parsed.as_array() {
            for item in arr {
                let name_with_owner = item
                    .get("nameWithOwner")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                if name_with_owner.is_empty() {
                    continue;
                }
                let name = item
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&name_with_owner)
                    .to_string();
                let description = item
                    .get("description")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let is_private = item
                    .get("isPrivate")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let updated_at = item
                    .get("updatedAt")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let url = item
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("https://github.com/{name_with_owner}"));
                let primary_language = item
                    .get("primaryLanguage")
                    .and_then(|v| v.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let default_branch = item
                    .get("defaultBranchRef")
                    .and_then(|v| v.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());

                repos.push(GitHubRepoItem {
                    name_with_owner,
                    name,
                    description,
                    is_private,
                    updated_at,
                    url,
                    primary_language,
                    default_branch,
                });
            }
        }
        Ok(repos)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Launches interactive GitHub CLI web OAuth login (`gh auth login --web`) or opens cli.github.com if `gh` is missing.
#[tauri::command]
async fn launch_github_auth() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if !check_executable_on_path("gh") {
            #[cfg(target_os = "windows")]
            let _ = silent_command("cmd")
                .args(["/C", "start", "", "https://cli.github.com/"])
                .spawn();
            #[cfg(target_os = "macos")]
            let _ = silent_command("open")
                .arg("https://cli.github.com/")
                .spawn();
            #[cfg(all(unix, not(target_os = "macos")))]
            let _ = silent_command("xdg-open")
                .arg("https://cli.github.com/")
                .spawn();
            return Ok("install_gh".to_string());
        }

        #[cfg(target_os = "windows")]
        {
            Command::new("cmd")
                .args([
                    "/C",
                    "start",
                    "GitHub Sign In — ZetaCode",
                    "cmd",
                    "/K",
                    "gh auth login --web --git-protocol https && echo. && echo Connected! You can close this window and return to ZetaCode.",
                ])
                .spawn()
                .map_err(|e| format!("Failed to launch GitHub login: {e}"))?;
        }

        #[cfg(target_os = "macos")]
        {
            silent_command("osascript")
                .args([
                    "-e",
                    "tell application \"Terminal\" to do script \"gh auth login --web --git-protocol https\"",
                ])
                .spawn()
                .map_err(|e| format!("Failed to launch Terminal for GitHub login: {e}"))?;
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            let _ = silent_command("x-terminal-emulator")
                .args(["-e", "gh auth login --web --git-protocol https"])
                .spawn()
                .or_else(|_| {
                    silent_command("gnome-terminal")
                        .args(["--", "gh", "auth", "login", "--web", "--git-protocol", "https"])
                        .spawn()
                });
        }

        Ok("terminal".to_string())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAccount {
    pub host: String,
    pub username: String,
    pub active: bool,
}

/// Parses every account `gh auth status` reports (gh ≥ 2.40 supports several per host).
/// Parsing text is intentional: `gh auth status` has no stable JSON output across versions.
fn parse_gh_accounts(raw: &str) -> Vec<GitHubAccount> {
    let mut accounts: Vec<GitHubAccount> = Vec::new();
    let mut host = String::from("github.com");
    for line in raw.lines() {
        let t = line.trim();
        if !t.is_empty() && !line.starts_with(' ') && !t.contains(' ') {
            host = t.to_string();
            continue;
        }
        if let Some(idx) = t.find(" account ") {
            let user = t[idx + " account ".len()..]
                .split_whitespace()
                .next()
                .unwrap_or("")
                .trim_matches(|c: char| !c.is_alphanumeric() && c != '-' && c != '_')
                .to_string();
            if !user.is_empty() {
                accounts.push(GitHubAccount { host: host.clone(), username: user, active: false });
            }
        } else if t.contains("Active account: true") {
            if let Some(last) = accounts.last_mut() {
                last.active = true;
            }
        }
    }
    accounts
}

/// Lists all GitHub CLI accounts signed in on this PC.
#[tauri::command]
async fn list_github_accounts() -> Result<Vec<GitHubAccount>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = silent_command("gh")
            .args(["auth", "status"])
            .output()
            .map_err(|_| "GitHub CLI (gh) is not installed".to_string())?;
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        Ok(parse_gh_accounts(&combined))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

fn validate_gh_username(username: &str) -> Result<(), String> {
    // GitHub logins: alphanumerics and single hyphens, ≤ 39 chars. Reject anything else
    // before it reaches a process argument.
    if username.is_empty()
        || username.len() > 39
        || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Invalid GitHub username".to_string());
    }
    Ok(())
}

/// Makes `username` the active GitHub CLI account (used by `gh` and git HTTPS pushes).
#[tauri::command]
async fn switch_github_account(username: String) -> Result<(), String> {
    validate_gh_username(&username)?;
    tauri::async_runtime::spawn_blocking(move || {
        let out = silent_command("gh")
            .args(["auth", "switch", "--hostname", "github.com", "--user", &username])
            .output()
            .map_err(|e| format!("Failed to run gh: {e}"))?;
        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Signs `username` out of the GitHub CLI on this PC.
#[tauri::command]
async fn logout_github_account(username: String) -> Result<(), String> {
    validate_gh_username(&username)?;
    tauri::async_runtime::spawn_blocking(move || {
        let out = silent_command("gh")
            .args(["auth", "logout", "--hostname", "github.com", "--user", &username])
            .output()
            .map_err(|e| format!("Failed to run gh: {e}"))?;
        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitIdentity {
    pub name: Option<String>,
    pub email: Option<String>,
}

fn read_git_global(key: &str) -> Option<String> {
    let out = silent_command("git").args(["config", "--global", key]).output().ok()?;
    let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !v.is_empty()).then_some(v)
}

/// Reads the global git author identity used for agent commits.
#[tauri::command]
async fn get_git_identity() -> Result<GitIdentity, String> {
    tauri::async_runtime::spawn_blocking(|| {
        Ok(GitIdentity {
            name: read_git_global("user.name"),
            email: read_git_global("user.email"),
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Writes the global git author identity (`git config --global user.name/email`).
#[tauri::command]
async fn set_git_identity(name: String, email: String) -> Result<(), String> {
    let name = name.trim().to_string();
    let email = email.trim().to_string();
    if name.is_empty() || name.len() > 120 || email.len() > 254 || !email.contains('@') {
        return Err("Enter a valid name and email".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        for (key, value) in [("user.name", &name), ("user.email", &email)] {
            let out = silent_command("git")
                .args(["config", "--global", key, value])
                .output()
                .map_err(|e| format!("Failed to run git: {e}"))?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub user_name: String,
    pub host_name: String,
}

/// OS user and machine name, so the UI labels "this device" with real values.
#[tauri::command]
fn get_device_info() -> DeviceInfo {
    let user_name = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "You".to_string());
    let host_name = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .or_else(|| {
            std::fs::read_to_string("/etc/hostname")
                .ok()
                .map(|s| s.trim().to_string())
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "This PC".to_string());
    DeviceInfo { user_name, host_name }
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
            set_keep_awake,
            terminal_exec,
            terminal_kill,
            terminal_complete,
            list_project_files,
            read_project_file,
            list_github_prs,
            list_github_issues,
            checkout_github_pr,
            get_git_status_summary,
            git_commit_all,
            write_project_file,
            search_project_files,
            detect_local_ports,
            create_git_checkpoint,
            restore_git_checkpoint,
            send_os_notification,
            show_in_explorer,
            check_app_update,
            check_provider_updates,
            update_provider_cli,
            get_github_auth_status,
            list_github_repos,
            launch_github_auth,
            list_github_accounts,
            switch_github_account,
            logout_github_account,
            get_git_identity,
            set_git_identity,
            get_device_info,
            provider_auth::get_provider_identity,
            provider_auth::launch_provider_login,
            provider_auth::remove_provider_profile,
            chat_attachments::save_chat_attachment,
            chat_attachments::read_image_data_url,
            chat_attachments::open_path_default
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
