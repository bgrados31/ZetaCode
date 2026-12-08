# ZetaCode — 1-Command Update & Native Installer Build Script (Windows PowerShell)
# Usage: .\scripts\update-zetacode.ps1

$ErrorActionPreference = "Stop"

Write-Host "`n[ZetaCode] Pulling latest changes from GitHub..." -ForegroundColor Cyan
git pull --ff-only

Write-Host "`n[ZetaCode] Installing frontend dependencies with Bun..." -ForegroundColor Cyan
bun install

Write-Host "`n[ZetaCode] Building production frontend..." -ForegroundColor Cyan
bun run build

Write-Host "`n[ZetaCode] Compiling standalone ZetaDaemon binary..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "src-tauri\bin" | Out-Null
bun run build:daemon

Write-Host "`n[ZetaCode] Building native Tauri v2 desktop installer (NSIS -setup.exe)..." -ForegroundColor Cyan
bun run tauri build

Write-Host "`n[ZetaCode] Done! Installers are ready in src-tauri\target\release\bundle\" -ForegroundColor Green
