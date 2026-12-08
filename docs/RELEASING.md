# ZetaCode — Production Release, Signing & Deployment Guide

This document explains how to version, sign, build, and publish production releases of **ZetaCode** for Windows, macOS, and Linux.

---

## 1. One-Time Setup: Signing Keys & GitHub Secrets

Tauri v2 signs updater artifacts (`.sig` + `latest.json`) using an Ed25519 keypair so users can verify updates cryptographically.

1. Generate your signing keypair locally (do **not** commit the private key):
   ```powershell
   bun run tauri signer generate -w "$env:USERPROFILE\.tauri\zetacode.key"
   ```
2. Copy the **public key** (`zetacode.key.pub`) if you later enable `tauri-plugin-updater` automatic in-app binary replacement in `src-tauri/tauri.conf.json`.
3. Add the following **GitHub Repository Secrets** (`Settings → Secrets and variables → Actions`):
   - `TAURI_SIGNING_PRIVATE_KEY`: full contents of `~/.tauri/zetacode.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: password used when generating the key (empty if none)

*(Optional — OS-level code signing to remove Windows SmartScreen / macOS Gatekeeper warnings):*
- **Windows**: configure `WINDOWS_CERTIFICATE` (base64 PFX) + `WINDOWS_CERTIFICATE_PASSWORD` or Azure Trusted Signing.
- **macOS**: configure `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`.

---

## 2. Cutting a Release (Automated Versioning + Changelog)

Preview the next version and auto-generated `CHANGELOG.md` entry without touching files:
```powershell
bun run release:dry -- minor
```

Bump version across `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `daemon/src/index.ts`, update `CHANGELOG.md`, run full verification (`bun test`, `bun run build`, `cargo check`), commit, tag `vX.Y.Z`, and push to trigger GitHub Actions:
```powershell
bun run release -- minor --tag --push
```

Supported bump arguments: `patch`, `minor`, `major`, or an explicit semver like `0.2.0`.

---

## 3. Automated CI & Multi-Platform Releases (GitHub Actions)

- **`.github/workflows/ci.yml`**: Runs on every push/PR to `main` (`bun test`, `tsc && vite build`, daemon bundle check, and `cargo check`).
- **`.github/workflows/release.yml`**: Runs automatically when a `v*` tag is pushed (or manually via **Actions → Release → Run workflow**):
  1. Executes pre-flight tests and TypeScript build.
  2. Builds native installers across **Windows (NSIS `-setup.exe`)**, **macOS (`aarch64` & `x64` `.dmg`)**, and **Linux (`.AppImage`, `.deb`)**. Formats come from `bundle.targets` in `tauri.conf.json`; MSI and rpm are intentionally skipped.
  3. Publishes the GitHub Release with all installers attached.
- **`.github/workflows/warm-cache.yml`**: A tag run can only restore caches saved on its own tag or on `main`, so release builds used to recompile every Rust dependency from scratch. This workflow builds the release binary on `main` (Windows + Linux, whenever `src-tauri/**` changes) and saves the Cargo cache under the shared key `release-<platform>` that `release.yml` restores.

### Why releases are fast now
- Release profile uses thin LTO + 16 codegen units instead of fat LTO + 1 unit.
- The crate builds only an `rlib` on desktop. The template's `staticlib`/`cdylib` are mobile-only and made every build link the crate three times.
- Windows skips WiX/MSI, Linux skips rpm, and release jobs don't spend time saving caches nobody can reuse.

---

## 4. In-App Update Checks & Local Windows Builds

- **In-App**: Open **Settings → About & Local Data** and click **Check for Updates** (`check_app_update` queries GitHub Releases asynchronously and compares semver against the installed version).
- **Local 1-command Windows installer build**:
  ```powershell
  .\scripts\update-zetacode.ps1
  ```
  Produces the native NSIS `-setup.exe` installer in `src-tauri\target\release\bundle\`.
