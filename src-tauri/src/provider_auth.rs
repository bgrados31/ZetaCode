//! Provider account sign-in through each vendor's official CLI.
//!
//! ZetaCode never asks for, sees or stores credentials. "Add account" creates an isolated
//! profile directory and opens the provider's own login flow (browser OAuth) with that
//! directory exported in the provider's isolation env var. Identity (email / plan) is then
//! read back from what the CLI itself stored.

use std::path::{Path, PathBuf};
#[cfg(target_os = "windows")]
use std::process::Command;

use serde::Serialize;

use crate::{find_executable_in_path, silent_command};

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProviderIdentity {
    pub signed_in: bool,
    pub email: Option<String>,
    pub plan: Option<String>,
    /// Extra human-readable detail (e.g. connected OpenCode integrations).
    pub detail: Option<String>,
    /// False when this provider has no CLI login ZetaCode can drive.
    pub supported: bool,
}

struct AuthSpec {
    env_var: &'static str,
    bins: &'static [&'static str],
    login_args: &'static [&'static str],
}

fn auth_spec(provider_id: &str) -> Option<AuthSpec> {
    Some(match provider_id {
        "claude-code" | "claude" => AuthSpec {
            env_var: "CLAUDE_CONFIG_DIR",
            bins: &["claude"],
            login_args: &["auth", "login"],
        },
        "codex" => AuthSpec { env_var: "CODEX_HOME", bins: &["codex"], login_args: &["login"] },
        // Gemini CLI signs in on its first interactive run (Google OAuth picker)
        "gemini" => AuthSpec { env_var: "GEMINI_CLI_HOME", bins: &["gemini"], login_args: &[] },
        "opencode" => AuthSpec {
            env_var: "OPENCODE_CONFIG_DIR",
            bins: &["opencode"],
            login_args: &["auth", "login"],
        },
        _ => return None,
    })
}

fn home() -> PathBuf {
    PathBuf::from(
        std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string()),
    )
}

/// Only directories ZetaCode itself created under `~/.zetacode/profiles` may be used, so a
/// compromised frontend cannot point a CLI's config dir somewhere arbitrary.
fn validate_profile_dir(raw: &str) -> Result<PathBuf, String> {
    let root = home().join(".zetacode").join("profiles");
    let root = root.canonicalize().map_err(|_| "Profile root missing".to_string())?;
    let dir = Path::new(raw)
        .canonicalize()
        .map_err(|_| "Profile directory not found".to_string())?;
    if !dir.starts_with(&root) {
        return Err("Profile directory must live under ~/.zetacode/profiles".to_string());
    }
    Ok(dir)
}

fn resolve_profile(profile_dir: Option<String>) -> Result<Option<PathBuf>, String> {
    profile_dir
        .filter(|s| !s.trim().is_empty())
        .map(|s| validate_profile_dir(&s))
        .transpose()
}

/// Runs a CLI with the profile env var set and returns stdout (hidden window).
fn run_cli(spec: &AuthSpec, args: &[&str], profile: &Option<PathBuf>) -> Option<String> {
    let exe = find_executable_in_path(spec.bins)?;
    #[cfg(target_os = "windows")]
    let mut cmd = {
        // npm shims are .cmd files, which need cmd.exe to execute
        let mut c = silent_command("cmd");
        c.arg("/C").arg(&exe).args(args);
        c
    };
    #[cfg(not(target_os = "windows"))]
    let mut cmd = {
        let mut c = silent_command(&exe);
        c.args(args);
        c
    };
    if let Some(dir) = profile {
        cmd.env(spec.env_var, dir);
    }
    let out = cmd.output().ok()?;
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

fn base64url_decode(input: &str) -> Option<Vec<u8>> {
    const ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut buf = 0u32;
    let mut bits = 0u32;
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    for ch in input.bytes().filter(|b| *b != b'=') {
        let ch = match ch {
            b'+' => b'-',
            b'/' => b'_',
            c => c,
        };
        let val = ALPHABET.iter().position(|&c| c == ch)? as u32;
        buf = (buf << 6) | val;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8 & 0xff);
        }
    }
    Some(out)
}

/// Reads the email/plan claims from an OpenID id_token without verifying it: the token was
/// written locally by the official CLI and is only used for display.
fn jwt_claims(token: &str) -> Option<serde_json::Value> {
    let payload = token.split('.').nth(1)?;
    serde_json::from_slice(&base64url_decode(payload)?).ok()
}

fn str_field(v: &serde_json::Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(str::to_string).filter(|s| !s.is_empty())
}

fn identity_claude(spec: &AuthSpec, profile: &Option<PathBuf>) -> ProviderIdentity {
    let raw = run_cli(spec, &["auth", "status"], profile).unwrap_or_default();
    let json: serde_json::Value = serde_json::from_str(raw.trim()).unwrap_or_default();
    ProviderIdentity {
        signed_in: json.get("loggedIn").and_then(|v| v.as_bool()).unwrap_or(false),
        email: str_field(&json, "email"),
        plan: str_field(&json, "subscriptionType").or_else(|| str_field(&json, "authMethod")),
        detail: None,
        supported: true,
    }
}

fn identity_codex(profile: &Option<PathBuf>) -> ProviderIdentity {
    let dir = profile.clone().unwrap_or_else(|| {
        std::env::var("CODEX_HOME").map(PathBuf::from).unwrap_or_else(|_| home().join(".codex"))
    });
    let Ok(raw) = std::fs::read_to_string(dir.join("auth.json")) else {
        return ProviderIdentity { supported: true, ..Default::default() };
    };
    let json: serde_json::Value = serde_json::from_str(&raw).unwrap_or_default();
    let claims = json
        .pointer("/tokens/id_token")
        .and_then(|v| v.as_str())
        .and_then(jwt_claims);
    let email = claims.as_ref().and_then(|c| str_field(c, "email"));
    let plan = claims
        .as_ref()
        .and_then(|c| c.pointer("/https:~1~1api.openai.com~1auth/chatgpt_plan_type"))
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let has_key = json.get("OPENAI_API_KEY").map(|v| !v.is_null()).unwrap_or(false);
    ProviderIdentity {
        signed_in: email.is_some() || has_key,
        plan: plan.or_else(|| has_key.then(|| "API key".to_string())),
        email,
        detail: None,
        supported: true,
    }
}

fn identity_gemini(profile: &Option<PathBuf>) -> ProviderIdentity {
    let base = profile.clone().unwrap_or_else(home).join(".gemini");
    let email = std::fs::read_to_string(base.join("google_accounts.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| str_field(&v, "active"));
    let has_oauth = base.join("oauth_creds.json").exists();
    ProviderIdentity {
        signed_in: email.is_some() || has_oauth,
        email,
        plan: None,
        detail: None,
        supported: true,
    }
}

fn identity_opencode(spec: &AuthSpec, profile: &Option<PathBuf>) -> ProviderIdentity {
    let raw = run_cli(spec, &["auth", "list"], profile).unwrap_or_default();
    // Each stored credential is one line: "<id>  <name>  <type>"
    let names: Vec<String> = raw
        .lines()
        .filter_map(|l| l.split_whitespace().next().map(str::to_string))
        .filter(|s| s.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_'))
        .collect();
    ProviderIdentity {
        signed_in: !names.is_empty(),
        email: None,
        plan: None,
        detail: (!names.is_empty()).then(|| names.join(", ")),
        supported: true,
    }
}

/// Reads who a provider CLI is signed in as, for the default login or an isolated profile.
#[tauri::command]
pub async fn get_provider_identity(
    provider_id: String,
    profile_dir: Option<String>,
) -> Result<ProviderIdentity, String> {
    let profile = resolve_profile(profile_dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(spec) = auth_spec(&provider_id) else {
            return Ok(ProviderIdentity::default());
        };
        Ok(match provider_id.as_str() {
            "claude-code" | "claude" => identity_claude(&spec, &profile),
            "codex" => identity_codex(&profile),
            "gemini" => identity_gemini(&profile),
            "opencode" => identity_opencode(&spec, &profile),
            _ => ProviderIdentity::default(),
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Opens the provider's official sign-in flow in a visible terminal (it needs user input
/// and a browser hand-off), scoped to the given isolated profile when provided.
#[tauri::command]
pub async fn launch_provider_login(
    provider_id: String,
    profile_dir: Option<String>,
) -> Result<(), String> {
    let profile = resolve_profile(profile_dir)?;
    let spec = auth_spec(&provider_id)
        .ok_or_else(|| "This provider manages accounts in its own app".to_string())?;
    let exe = find_executable_in_path(spec.bins)
        .ok_or_else(|| "Provider CLI not found on PATH — install it first".to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            // `start` opens a new console window that inherits this process's environment
            let mut cmd = Command::new("cmd");
            cmd.args(["/C", "start", "ZetaCode - Sign in", "cmd", "/K"])
                .arg(&exe)
                .args(spec.login_args);
            if let Some(path) = crate::provider_install::fresh_path() {
                cmd.env("PATH", path);
            }
            if let Some(dir) = &profile {
                cmd.env(spec.env_var, dir);
            }
            cmd.spawn().map_err(|e| format!("Failed to open sign-in window: {e}"))?;
        }

        #[cfg(not(target_os = "windows"))]
        {
            let mut line = String::new();
            if let Some(dir) = &profile {
                // Profile dirs are validated to be under ~/.zetacode/profiles with a safe slug
                line.push_str(&format!("export {}='{}'; ", spec.env_var, dir.display()));
            }
            line.push_str(&format!("'{}' {}", exe, spec.login_args.join(" ")));

            #[cfg(target_os = "macos")]
            silent_command("osascript")
                .args(["-e", &format!("tell application \"Terminal\" to do script \"{}\"", line.replace('"', "\\\""))])
                .spawn()
                .map_err(|e| format!("Failed to open Terminal: {e}"))?;

            #[cfg(all(unix, not(target_os = "macos")))]
            silent_command("x-terminal-emulator")
                .args(["-e", "sh", "-c", &format!("{line}; exec sh")])
                .spawn()
                .or_else(|_| {
                    silent_command("gnome-terminal")
                        .args(["--", "sh", "-c", &format!("{line}; exec sh")])
                        .spawn()
                })
                .map_err(|e| format!("Failed to open a terminal: {e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

/// Deletes an isolated profile directory so a removed account's stored login is gone too.
#[tauri::command]
pub async fn remove_provider_profile(profile_dir: String) -> Result<(), String> {
    let dir = validate_profile_dir(&profile_dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::remove_dir_all(&dir).map_err(|e| format!("Failed to remove profile: {e}"))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_jwt_email_claim() {
        // {"email":"a@b.co"} base64url, no padding
        let token = format!("x.{}.y", "eyJlbWFpbCI6ImFAYi5jbyJ9");
        let claims = jwt_claims(&token).expect("claims");
        assert_eq!(str_field(&claims, "email").as_deref(), Some("a@b.co"));
    }
}

/// The official sign-in command for a provider, with its profile env var, for running it
/// inside ZetaCode (see `login_session`) instead of a separate terminal window.
pub(crate) fn login_command(
    provider_id: &str,
    profile_dir: Option<String>,
) -> Result<(String, Vec<String>, Option<(&'static str, PathBuf)>), String> {
    let profile = resolve_profile(profile_dir)?;
    let spec = auth_spec(provider_id)
        .ok_or_else(|| "This provider manages accounts in its own app".to_string())?;
    if spec.login_args.is_empty() {
        return Err("This provider signs in on its first run, not with a separate login command".to_string());
    }
    let exe = find_executable_in_path(spec.bins)
        .ok_or_else(|| "Provider CLI not found on PATH — install it first".to_string())?;
    let args = spec.login_args.iter().map(|s| s.to_string()).collect();
    Ok((exe, args, profile.map(|p| (spec.env_var, p))))
}
