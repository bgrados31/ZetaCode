<div align="center">

<img src="docs/assets/hero-banner.jpg" alt="ZetaCode — Local-First Multi-Agent Development Environment" width="100%" />

<br />
<br />

<p align="center">
  <img src="docs/assets/logo.jpg" alt="ZetaCode Logo" width="56" height="56" />
</p>

# ZetaCode

**A local-first, high-performance Agent Development Environment (ADE).**  
Built with **Tauri v2 (Rust)**, **React 19**, **TypeScript**, and **Tailwind CSS v4** — combining calm architectural clarity, 60 FPS phosphor-matrix telemetry, and seamless multi-agent delta handoff.

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2%20(Rust)-2dd4bf?style=flat-square&logo=tauri&logoColor=0b0b0d" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/React-19-ededef?style=flat-square&logo=react&logoColor=0b0b0d" alt="React 19" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=0b0b0d" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178c6?style=flat-square&logo=typescript&logoColor=ffffff" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Runtime-Bun-f472b6?style=flat-square&logo=bun&logoColor=0b0b0d" alt="Bun" />
  <img src="https://img.shields.io/badge/Status-Phase%201%20Complete-34d399?style=flat-square" alt="Phase 1 Complete" />
</p>

[Architecture](docs/ARCHITECTURE.md) · [Design System](docs/DESIGN_SYSTEM.md) · [Master Plan](docs/PLAN.md) · [Engineering Rules](AGENTS.md)

</div>

---

## Philosophy

Most AI coding tools force an uncomfortable choice: bloated Electron shells that consume gigabytes of RAM, or raw terminal UIs that lack visual diffs, checkpoints, and multi-agent awareness.

**ZetaCode** is engineered around four principles:

1. **Native & Local-First** — A thin **Tauri v2 + Rust** shell (~40–80 MB RAM) over Windows Acrylic translucency, with all projects, SQLite state, and agent credentials staying strictly on your machine.
2. **Calm Matrix / Phosphor Signal Aesthetic** — High-contrast monochrome surfaces paired with a single semantic accent, concentric corners, and purposeful **60 FPS physical-pixel canvas telemetry** that comes alive when agents think, stream, switch context, or ask for approval — then settles quietly into clean editorial prose.
3. **Decoupled UI & Swappable Organs** — The UI never speaks directly to any vendor CLI. Every interaction flows through typed contracts (`src/core/contracts/`) and an `AgentBackendAdapter` boundary (`MockAdapter` → `T3ProtocolAdapter` → `ZetaDaemonAdapter`).
4. **Compact Multi-Agent Delta Handoff** — Switch between **Claude Code**, **Codex**, **OpenCode**, and **SubQ** inside the *same* thread by transferring a structured ~1.5k–3k token state + delta on return instead of replaying 100k+ token logs.

---

## Key Features

| Area | Highlights |
| :--- | :--- |
| **Real coding agents, your accounts** | Detects and drives the CLIs installed on your PC (**Claude Code**, **Codex**, **OpenCode**, **Gemini**, **Antigravity**, **Devin**, **Cursor Agent**, **Grok**, **Aider**). Extra accounts sign in through each provider's **official login** into isolated profiles: ZetaCode never asks for emails or passwords. Models are the ones each CLI really accepts (`Default` lets the CLI decide). |
| **Live agent activity, like Zeron** | The chat reads the way the agent worked: prose → **"edited 1 file · read 1 file · ran 1 command"** → prose. Expanding a group shows chronological rows (`Edited Composer.tsx`, `Read …`, `Searched …`, `Ran bun test`, `Used <tool>`) with the agent's reasoning in between, a live Matrix strip and timer while it runs, and the whole transcript persisted for reloads. |
| **Subagents in the same chat** | Delegated runs (Claude `Task`/`Agent`, OpenCode `task`) get their own card with type, task, live timer, nested steps and final report, plus a **Running** tray above the composer. |
| **Attachments & clickable references** | `Ctrl+V` images (saved locally, sent as paths agents can open), long pastes collapsed into a **Pasted text** chip that is still sent verbatim, pasted/dropped paths and URLs as chips. Paths, files and links in any message, yours or the agent's, are clickable: image preview, full text, open in the inspector or with the OS, open in the browser. |
| **Projects & quick chats** | Open a local folder or clone from GitHub (multi-account `gh`), or start a chat without a project: each quick chat gets its own folder under `~/.zetacode/scratchpad/`. Optional Git worktree per thread. |
| **Multi-agent handoff & rate-limit recovery** | Switch provider inside the same thread with a compact ~1.5k–3k token state + delta, and continue on another model from a **Rate Limit Handoff Card** when a quota hits. |
| **Checkpoints, rollback & prompt queue** | Numbered turn checkpoints with **Edit & Rollback**, **Fork from here**, **Regenerate**, and a prompt queue while an agent is streaming. |
| **Side panel inspector** | Diffs, integrated terminal, project files, Git & GitHub (PRs/issues), project search, an internal browser for local ports, side chats and the compact context state. Resizable panes with a hover rail. |
| **Command palette & slash commands** | `Ctrl+K` search across threads, branches, projects and actions; `@` file mentions; `/` commands discovered live from each CLI plus ZetaCode's own. |
| **Themes & language** | Semantic Tailwind v4 tokens, built-in themes + accents, VS Code theme import, and full **English / Español** UI. |
| **Local-first & private** | Runs entirely on your PC (Tauri v2 shell + detached Bun `ZetaDaemon` with a SQLite journal), strict webview CSP, opt-in MCP servers, and a **Copy diagnostics** report with no emails, paths or project names. |

---
## Architecture

```mermaid
flowchart LR
    subgraph Desktop["ZetaCode Desktop Shell (Tauri v2 + React 19)"]
        UI["UI Features\n(Sidebar · Chat · Inspector · Settings)"]
        Store["Zustand Atomic Store\n(Normalized State)"]
        Contract["AgentBackendAdapter\n& AgentEvent Stream"]
        Rust["Tauri v2 Rust Commands\n(Acrylic · Folder Picker · Git · Editor)"]
    end

    subgraph Backends["Swappable Organs"]
        Mock["Phase 1: MockAdapter"]
        T3["Phase 2: T3ProtocolAdapter\n(+ Native T3 iOS via Tailscale)"]
        Daemon["Phase 3-4: ZetaDaemon\n(ACP + Native Drivers + SQLite Journal)"]
    end

    UI --> Store --> Contract
    UI --> Rust
    Contract --> Mock
    Contract -.-> T3
    Contract -.-> Daemon
```

### Folder Structure

```text
src/
├── app/                 # Frameless Titlebar, ThemeSync, global shortcuts
├── components/ui/       # Reusable primitives (Button, Modal, ContextMenu, HoverGlideList, AsciiSignal, AmbientMatrixBackdrop)
├── core/
│   ├── contracts/       # Pure TypeScript interfaces (Thread, Message, AgentEvent, AgentBackendAdapter)
│   ├── adapters/        # Swappable backends (mock.ts → t3.ts → daemon.ts)
│   ├── store/           # Atomic Zustand stores (useZetaStore, useSettingsStore)
│   └── themes/          # Data-only theme presets
├── features/            # Domain modules: sidebar, chat, inspector, projects, settings, command-palette, gallery
├── lib/                 # Utilities (cn, contrast, Web Audio sound cues)
└── styles/              # Tailwind CSS v4 @theme semantic tokens & animations
src-tauri/               # Rust backend (Windows Acrylic vibrancy, async folder/git commands, least-privilege capabilities)
```

---

## Getting Started

### Prerequisites
- [Bun](https://bun.sh/) (`>= 1.1`)
- [Rust & Cargo](https://rustup.rs/) (for Tauri v2 native desktop shell)

### Development

```bash
# Install dependencies
bun install

# Run web preview (Vite)
bun run dev

# Run native desktop app (Tauri v2 + Rust)
bun run tauri dev
```

### Verification & Production Build

```bash
# Typecheck + Vite production bundle
bun run build

# Verify Rust backend
cargo check --manifest-path src-tauri/Cargo.toml

# Build native desktop installer
bun run tauri build
```

---

## Roadmap

- [x] **Foundation & design system**: Tauri v2 + React 19 + Tailwind v4, `AGENTS.md` rules, Zeron-inspired theme engine and responsive 360px → 4K shell.
- [x] **Live backend**: detached `ZetaDaemon` with real CLI drivers, normalised `AgentEvent` stream and `seq` journal; native Rust Git, editor, terminal, search and GitHub commands.
- [x] **Production onboarding**: full-window setup wizard, provider detection and install, official provider sign-in, GitHub import, Connections settings, EN/ES.
- [x] **Agent transparency**: chronological activity rails, subagent cards and Running tray, attachments with clickable chips, persisted transcripts.
- [x] **Installers**: Windows (`.exe`/`.msi`), macOS (`.dmg`) and Linux (`.deb`/`.rpm`/`.AppImage`) built by GitHub Actions on every tag.
- [ ] **Code signing & auto-updater**: signed installers and in-app updates.
- [ ] **T3 iOS live pairing** over Tailscale through `T3ProtocolAdapter`.
- [ ] **Shared ACP driver** for ACP-compatible agents.
---

<div align="center">
  <sub>Engineered for speed, clarity, and calm focus.</sub>
</div>
