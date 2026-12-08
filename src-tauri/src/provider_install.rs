//! One-click install of provider CLIs through their official channels, plus a "fresh PATH"
//! so tools installed while ZetaCode is running are found without restarting the app.
//!
//! Windows uses winget (the vendors publish official packages); macOS/Linux use the vendors'
//! own install scripts or npm. Nothing is downloaded from unofficial mirrors.

use std::ffi::OsString;
use std::sync::RwLock;

use crate::silent_command;

static FRESH_PATH: RwLock<Option<OsString>> = RwLock::new(None);

/// The PATH child processes should see: the live user + machine PATH (Windows registry) or the
/// login-shell bin dirs (macOS apps launched from Finder get a minimal PATH), merged with ours.
pub fn fresh_path() -> Option<OsString> {
    FRESH_PATH.read().ok().and_then(|p| p.clone())
}

/// Re-reads PATH from the OS. Cheap enough to call before each provider scan.
pub fn refresh_path() {
    let mut dirs: Vec<String> = Vec::new();
    let sep = if cfg!(windows) { ';' } else { ':' };
    let mut push = |d: &str| {
        let d = d.trim();
        if !d.is_empty() && !dirs.iter().any(|x| x.eq_ignore_ascii_case(d)) {
            dirs.push(d.to_string());
        }
    };

    #[cfg(target_os = "windows")]
    {
        // Command::new (not silent_command) to avoid recursion into the PATH we are building.
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("powershell")
            .creation_flags(0x0800_0000)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "[Environment]::GetEnvironmentVariable('Path','User'); [Environment]::GetEnvironmentVariable('Path','Machine')",
            ])
            .output();
        if let Ok(o) = out {
            for line in String::from_utf8_lossy(&o.stdout).lines() {
                line.split(';').for_each(&mut push);
            }
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            push(&format!("{local}\\Microsoft\\WinGet\\Links"));
        }
    }

    if let Ok(cur) = std::env::var("PATH") {
        cur.split(sep).for_each(&mut push);
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            for d in [".local/bin", ".opencode/bin", ".bun/bin", ".npm-global/bin"] {
                push(&format!("{home}/{d}"));
            }
        }
        for d in ["/opt/homebrew/bin", "/usr/local/bin"] {
            push(d);
        }
    }

    if let Ok(mut slot) = FRESH_PATH.write() {
        *slot = Some(OsString::from(dirs.join(&sep.to_string())));
    }
}

fn run(program: &str, args: &[&str]) -> Result<(), String> {
    let out = silent_command(program)
        .args(args)
        .output()
        .map_err(|e| format!("Could not start {program}: {e}"))?;
    if out.status.success() {
        return Ok(());
    }
    let text = String::from_utf8_lossy(&out.stderr).trim().to_string();
    let text = if text.is_empty() { String::from_utf8_lossy(&out.stdout).trim().to_string() } else { text };
    let tail: String = text.lines().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
    Err(if tail.is_empty() { format!("{program} exited with {}", out.status) } else { tail })
}

fn has(program: &str) -> bool {
    #[cfg(target_os = "windows")]
    let probe = silent_command("where.exe").arg(program).output();
    #[cfg(not(target_os = "windows"))]
    let probe = silent_command("which").arg(program).output();
    probe.map(|o| o.status.success()).unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn winget_install(id: &str) -> Result<(), String> {
    let r = run(
        "winget",
        &[
            "install", "--exact", "--id", id, "--silent", "--disable-interactivity",
            "--accept-package-agreements", "--accept-source-agreements",
        ],
    );
    // winget returns non-zero when the package is already installed and up to date.
    match r {
        Err(e) if e.contains("already installed") || e.contains("No newer package") => Ok(()),
        other => other,
    }
}

fn npm_global(pkg: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if !has("npm") {
            // Node.js is a prerequisite for npm-only CLIs; install the official LTS first.
            winget_install("OpenJS.NodeJS.LTS")?;
            refresh_path();
        }
        return run("cmd", &["/C", "npm", "install", "-g", "--no-audit", "--no-fund", pkg]);
    }
    #[cfg(not(target_os = "windows"))]
    {
        if !has("npm") {
            return Err("This provider needs Node.js. Install Node.js LTS from https://nodejs.org and try again.".into());
        }
        run("npm", &["install", "-g", "--no-audit", "--no-fund", pkg])
    }
}

#[cfg(not(target_os = "windows"))]
fn script_install(url: &str) -> Result<(), String> {
    run("bash", &["-c", &format!("curl -fsSL {url} | bash")])
}

fn install(provider_id: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let winget_id = match provider_id {
            "claude-code" | "claude" => Some("Anthropic.ClaudeCode"),
            "codex" => Some("OpenAI.Codex"),
            "opencode" => Some("Anomaly.OpenCode"),
            "antigravity" => Some("Google.AntigravityCLI"),
            _ => None,
        };
        if let Some(id) = winget_id {
            if has("winget") {
                return winget_install(id);
            }
            if matches!(provider_id, "claude-code" | "claude") {
                return run(
                    "powershell",
                    &["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex"],
                );
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match provider_id {
            "claude-code" | "claude" => return script_install("https://claude.ai/install.sh"),
            "opencode" => return script_install("https://opencode.ai/install"),
            _ => {}
        }
    }
    match provider_id {
        "codex" => npm_global("@openai/codex"),
        "gemini" => npm_global("@google/gemini-cli"),
        "opencode" => npm_global("opencode-ai"),
        "claude-code" | "claude" => npm_global("@anthropic-ai/claude-code"),
        "antigravity" => Err("UNSUPPORTED: Antigravity has no automatic installer for this system yet.".into()),
        other => Err(format!("UNSUPPORTED: {other} cannot be installed automatically.")),
    }
}

/// Which supported code editors are installed (their launcher is on PATH), so onboarding and
/// Settings can preselect one instead of assuming VS Code.
#[tauri::command]
pub async fn detect_editors() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if fresh_path().is_none() {
            refresh_path();
        }
        [("vscode", "code"), ("cursor", "cursor"), ("zed", "zed"), ("antigravity", "antigravity")]
            .into_iter()
            .filter(|(_, bin)| has(bin))
            .map(|(id, _)| id.to_string())
            .collect()
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))
}

/// Installs a provider CLI system-wide (user scope where the channel allows it) through its
/// official channel, then refreshes PATH so the next scan and every spawned agent can find it.
/// Errors starting with `UNSUPPORTED:` mean the UI should fall back to the vendor's download page.
#[tauri::command]
pub async fn install_provider_cli(provider_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let res = install(&provider_id);
        refresh_path();
        res
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

fn winget_id(provider_id: &str) -> Option<&'static str> {
    match provider_id {
        "claude-code" | "claude" => Some("Anthropic.ClaudeCode"),
        "codex" => Some("OpenAI.Codex"),
        "opencode" => Some("Anomaly.OpenCode"),
        "antigravity" => Some("Google.AntigravityCLI"),
        _ => None,
    }
}

fn npm_package(provider_id: &str) -> Option<&'static str> {
    match provider_id {
        "claude-code" | "claude" => Some("@anthropic-ai/claude-code@latest"),
        "codex" => Some("@openai/codex@latest"),
        "opencode" => Some("opencode-ai@latest"),
        "gemini" => Some("@google/gemini-cli@latest"),
        _ => None,
    }
}

/// Updates a provider through the channel it was installed with, judged from the executable's
/// location: winget-managed → `winget upgrade`; npm global → `npm i -g pkg@latest`; the vendor's
/// native installer → its own self-update (`claude update`, `opencode upgrade`). Updating a
/// winget/native install with npm would leave two copies fighting over PATH.
pub fn update(provider_id: &str, exe: &str) -> Result<String, String> {
    let lower = exe.replace(char::from(92), "/").to_lowercase();
    #[cfg(target_os = "windows")]
    if lower.contains("/winget/") {
        if let Some(id) = winget_id(provider_id) {
            let r = run(
                "winget",
                &[
                    "upgrade", "--exact", "--id", id, "--silent", "--disable-interactivity",
                    "--accept-package-agreements", "--accept-source-agreements",
                ],
            );
            return match r {
                Err(e) if e.contains("No available upgrade") || e.contains("No applicable") => {
                    Ok(format!("{id} is already the newest version published on winget"))
                }
                Err(e) => Err(e),
                Ok(()) => Ok(format!("Updated {id}")),
            };
        }
    }
    let is_npm = lower.contains("/npm/") || lower.contains("node_modules") || lower.contains("/nodejs/");
    if !is_npm {
        let self_update: Option<&[&str]> = match provider_id {
            "claude-code" | "claude" => Some(&["update"]),
            "opencode" => Some(&["upgrade"]),
            _ => None,
        };
        if let Some(args) = self_update {
            #[cfg(target_os = "windows")]
            let r = {
                let mut full = vec!["/C", exe];
                full.extend_from_slice(args);
                run("cmd", &full)
            };
            #[cfg(not(target_os = "windows"))]
            let r = run(exe, args);
            return r.map(|()| format!("Updated {provider_id}"));
        }
    }
    let pkg = npm_package(provider_id).ok_or_else(|| format!("Automatic update is not configured for {provider_id}"))?;
    npm_global(pkg).map(|()| format!("Updated {pkg}"))
}
