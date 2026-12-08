//! Sign-in flows (GitHub CLI, provider CLIs) run inside ZetaCode instead of a console window.
//!
//! The official login command runs hidden with piped stdio. Its output streams to the UI as
//! `login-session-output` events (the UI turns URLs into buttons and one-time codes into copy
//! chips); whatever the user types or pastes is written to its stdin. `login-session-exit`
//! reports the exit code. Credentials are handled by the vendor CLI, never stored by ZetaCode.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::{find_executable_in_path, silent_command};

struct LiveSession {
    child: Arc<Mutex<Child>>,
    stdin: Option<ChildStdin>,
}

static SESSIONS: LazyLock<Mutex<HashMap<String, LiveSession>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OutputEvent {
    id: String,
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExitEvent {
    id: String,
    code: Option<i32>,
}

fn pump<R: Read + Send + 'static>(app: AppHandle, id: String, mut reader: R) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        // Chunks, not lines: prompts like "Paste code here >" don't end with a newline.
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 {
                break;
            }
            let text = String::from_utf8_lossy(&buf[..n]).to_string();
            let _ = app.emit("login-session-output", OutputEvent { id: id.clone(), text });
        }
    });
}

/// Starts a sign-in flow: `kind` is "github" or "provider" (with `provider_id` and an optional
/// isolated `profile_dir`). Returns the session id. Fails with `INSTALL_GH` when gh is missing.
#[tauri::command]
pub async fn start_login_session(
    app: AppHandle,
    kind: String,
    provider_id: Option<String>,
    profile_dir: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (exe, args, env) = if kind == "github" {
            let gh = find_executable_in_path(&["gh"]).ok_or_else(|| "INSTALL_GH".to_string())?;
            let args = ["auth", "login", "--web", "--git-protocol", "https", "-h", "github.com"];
            (gh, args.iter().map(|s| s.to_string()).collect::<Vec<_>>(), None)
        } else {
            crate::provider_auth::login_command(provider_id.as_deref().unwrap_or_default(), profile_dir)?
        };

        #[cfg(target_os = "windows")]
        let mut cmd = if exe.to_lowercase().ends_with(".cmd") || exe.to_lowercase().ends_with(".bat") {
            let mut c = silent_command("cmd");
            c.arg("/C").arg(&exe);
            c
        } else {
            silent_command(&exe)
        };
        #[cfg(not(target_os = "windows"))]
        let mut cmd = silent_command(&exe);
        cmd.args(&args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        if let Some((var, dir)) = env {
            cmd.env(var, dir);
        }
        let mut child = cmd.spawn().map_err(|e| format!("Could not start sign-in: {e}"))?;

        let id = format!("login-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0));
        if let Some(out) = child.stdout.take() {
            pump(app.clone(), id.clone(), out);
        }
        if let Some(err) = child.stderr.take() {
            pump(app.clone(), id.clone(), err);
        }
        let stdin = child.stdin.take();
        let child = Arc::new(Mutex::new(child));
        SESSIONS
            .lock()
            .map_err(|_| "Session table poisoned".to_string())?
            .insert(id.clone(), LiveSession { child: child.clone(), stdin });

        let (app_w, id_w) = (app.clone(), id.clone());
        std::thread::spawn(move || loop {
            let status = child.lock().ok().and_then(|mut c| c.try_wait().ok().flatten());
            if let Some(status) = status {
                if let Ok(mut s) = SESSIONS.lock() {
                    s.remove(&id_w);
                }
                let _ = app_w.emit("login-session-exit", ExitEvent { id: id_w, code: status.code() });
                break;
            }
            std::thread::sleep(Duration::from_millis(250));
        });
        Ok(id)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Sends a line (a pasted code or token, or just Enter) to the sign-in flow.
#[tauri::command]
pub async fn login_session_input(id: String, text: String) -> Result<(), String> {
    let mut sessions = SESSIONS.lock().map_err(|_| "Session table poisoned".to_string())?;
    let session = sessions.get_mut(&id).ok_or_else(|| "This sign-in has already finished".to_string())?;
    let stdin = session.stdin.as_mut().ok_or_else(|| "This sign-in doesn't accept input".to_string())?;
    stdin
        .write_all(format!("{}\n", text.trim_end()).as_bytes())
        .and_then(|_| stdin.flush())
        .map_err(|e| format!("Could not send input: {e}"))
}

/// Cancels a running sign-in flow.
#[tauri::command]
pub async fn login_session_cancel(id: String) -> Result<(), String> {
    let session = SESSIONS.lock().map_err(|_| "Session table poisoned".to_string())?.remove(&id);
    if let Some(s) = session {
        if let Ok(mut child) = s.child.lock() {
            let _ = child.kill();
        }
    }
    Ok(())
}
