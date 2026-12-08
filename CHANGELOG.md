# Changelog

All notable changes to **ZetaCode** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and ZetaCode adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.8.6] - 2026-12-08

### Added
- curved tree connectors for project threads, roomier rows, corner-hugging resize highlight (62817ed)
- update ZetaCode in place instead of opening GitHub (8c2b6b5)

### Fixed
- smooth expand/restore — animate width, hide chat reflow, drop matrix burst (138e1ad)
- use the real accent-fg token (accent-ink was undefined, hiding text on accent fills) (29e445a)
- list only items that actually have an update (40b0dbd)

## [0.8.5] - 2026-12-08

### Added
- anchor latest prompt at top of viewport & right-aligned provider handoff badge (04cf69f)

## [0.8.4] - 2026-12-08

### Added
- in-app sign-in modal, side account flyout, red error cards & UI polish (6d9507c)

## [0.8.3] - 2026-12-08

### Fixed
- broken regex in the ACP agent delete route (d32e81c)

## [0.8.2] - 2026-12-08

### Added
- run any Agent Client Protocol agent, from the official registry or a local command (668d94b)
- one-click provider installs, calmer new chat, GitHub opt-in, image thumbnails (01f90dc)

### Fixed
- show the update button only when something can update (e097eaf)

### Changed
- create the GitHub release from the release script (0c5a61c)
- make release builds much faster (2f96468)

## [0.8.1] - 2026-12-08

### Added
- Zeron-style activity rows; docs: refresh README and architecture (266a7de)

## [0.8.0] - 2026-12-08

### Added
- paste images, long-text chips, path/URL chips, clickable refs everywhere (a64efdd)
- chronological live activity like the agent worked, persisted on reload (f58b0de)

## [0.7.0] - 2026-12-08

### Added
- show subagents live, per-chat quick-chat folders, visible resize rails (c59ede5)

### Changed
- per-chat quick-chat folders and subagent events (0e9f1d8)

## [0.6.0] - 2026-12-08

### Added
- copy diagnostics, real version fallbacks, clean uninstall (e876c3a)
- translate chat/sidebar/inspector/projects, add a CSP (521d70f)

### Fixed
- real CLI models, safe chat starters, opt-in MCP defaults (39e7382)

### Changed
- translate toasts and palette, hide dev workbench, document contracts (d7ae0ee)

## [0.5.0] - 2026-12-08

### Added
- sign in to provider accounts via official CLI login, never typed credentials (8eb8e0f)

## [0.4.0] - 2026-12-08

### Added
- Connections section with GitHub multi-account and git identity (b1f2135)
- full-window first-run experience with matrix backdrop (4ccbfd2)

### Fixed
- translate Settings copy and replace hardcoded user/device names (b31270c)
- remove placeholder providers, accounts and invented usage from production (7ff9be3)

## [0.3.0] - 2026-12-08

### Added
- setup wizard, GitHub repo import, project-less quick chats, and silent background processes (df42bf4)

### Changed
- keep Cargo.lock package version in sync with release bumps (5d368e2)

## [0.2.3] - 2026-12-08

### Fixed
- allow http://tauri.localhost origin for Windows WebView2 production installs (838e1cd)

## [0.2.2] - 2026-12-08

### Fixed
- stop detached zeta-daemon.exe cleanly via NSIS pre-install/pre-uninstall hooks and set ZetaCode installer icon (b757ff0)

## [0.2.1] - 2026-12-08

### Fixed
- fix popover toggle reopen on trigger click and boot cleanly into ZetaDaemon with retries (no Mock fallback in desktop) (fc43712)

## [0.2.0] - 2026-12-08

### Added
- make Earth 3D the primary backdrop (remove World) and add typed English/Spanish language switcher (596c644)
- add unified App & Provider CLI updates popover in Titlebar and optional SubQ /analyze tip & command (c4c6d4c)

### Added
- Unified CLI driver registry and automatic skill/command discovery for 10 providers (`claude-code`, `codex`, `opencode`, `gemini`, `antigravity`, `devin`, `cursor`, `grok`, `aider`, `ollama`).
- Real per-provider `/` slash command autocomplete (live `system/init` capture, recursive `SKILL.md` scanning, Gemini `.toml` & Markdown template expansion, OpenCode `--command` flag) and real workspace `@` file mentions in `Composer`.
- 7-item ADE developer pack: native Rust commands (`write_project_file`, `search_project_files`, `detect_local_ports`, `create/restore_git_checkpoint`, `send_os_notification`), inline `Ctrl+S` file editor, global `Ctrl+Shift+F` project search, live local ports detector, visual Git worktrees manager, automatic pre-turn Git checkpoints, OS notifications, and backend-connected Side Chat with active file attachment.
- Automated release pipeline (`scripts/release.ts`), GitHub Actions CI (`ci.yml`) and multi-platform Tauri v2 release workflow (`release.yml`), plus in-app GitHub release update checker in Settings → About.

### Performance & Security
- Long-chat optimizations: `requestAnimationFrame` delta batching with O(1) tail updates, progressive 40-message transcript windowing with `content-visibility: auto`, isolated streaming timer, memoized `CodeFence`, daemon 35ms SQLite delta coalescing + automatic `event_journal` pruning, and cache-friendly local context compaction (`0 extra LLM tokens`).
- Code-split Vite production bundle (-78% main chunk), memoized `DiffViewer`, and hardened daemon CORS / CSWSH origin validation + internal browser URL normalization.

## [0.1.0] - 2026-12-07

### Added
- Initial local-first **ZetaCode** Agent Development Environment built with Tauri v2 (Rust), React 19, TypeScript, Tailwind CSS v4, and detached Bun `ZetaDaemon` with SQLite WAL persistence.
- Multi-agent workspace with compact/delta context handoff, integrated terminal, Git & GitHub PR/Issue panel, syntax-highlighted file explorer, internal responsive browser preview, theme presets, and T3 protocol compatibility.
