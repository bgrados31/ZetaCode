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

## Key Features (Phase 1)

| Area | Highlights |
| :--- | :--- |
| **Frameless Native Shell** | Custom 40px titlebar with multi-tab threads (`×`, middle-click, right-click menu), resizable frosted inset Sidebar & Inspector, Windows Acrylic vibrancy, and responsive 360px → 4K layout. |
| **60 FPS Ambient New Chat** | Architectural dot-matrix backdrops (**World Map**, **Neural Graph**, **3D Rotating Earth**, **Topology**, or **Auto**) with live digitizing assembly and interactive cursor response. |
| **Live Agent Telemetry** | Continuous Matrix status strips (`THINKING` → `EXECUTING` → `PATCHING`), live elapsed timer, streaming Matrix caret, smooth `ResizeObserver` autoscroll, and live 2-line terminal output previews. |
| **Multi-Agent Handoff & Rate-Limit Recovery** | One-click provider switching inside the same thread with a full-workspace Matrix wave, `HandoffPill` telemetry bridge, and interactive **Rate Limit Handoff Cards** to seamlessly continue on another model when a quota hits. |
| **Checkpoints, Rollback & Prompt Queue** | Numbered turn checkpoints (`#01`, `#02`) with inline **`Edit & Rollback`**, **`Fork from here`**, **`Regenerate`**, and a **Prompt Queue** (`Queue #1`, `Send now`) so you can queue follow-ups while an agent is streaming. |
| **Interactive Decisions & Approvals** | Inline monochrome + single-accent **Decision Cards** (multi-option + custom input) and **Supervised Execution Gates** that collapse into clean 1-line summaries once resolved. |
| **Side Panel Inspector** | Closeable file diff tabs with syntax-highlighted unified diffs, **Panel** button on any code block, mock terminal, **Compact Context State** viewer, and full-workspace expand (`⤢`). |
| **Command Palette & Slash Commands** | `Ctrl+K` Matrix search with instant substring highlighting across threads, branches, projects, and actions; `@` file mentions; and `/` slash commands (`/new`, `/plan`, `/fork`, `/diff`, `/context`, `/archive`, `/settings`). |
| **Theme Engine** | 100% semantic CSS custom properties (`@theme` Tailwind v4) with 8 built-in presets (**ZetaCode Phosphor**, **VS Code Default**, **Catppuccin**, **Tokyo Night**, **Dracula**, **GitHub**, **Ayu Mirage**, **Gruvbox**) + 6 accent presets + `/gallery` UI workbench. |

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

- [x] **Phase 0 — Foundation & Rules**: Tauri v2 + React 19 + Tailwind v4 scaffold, architectural rules (`AGENTS.md`), and Zeron-inspired design system.
- [x] **Phase 1 — Design System, Theme Engine & Interactive ADE Shell**: Complete responsive UI, 8 themes, 60 FPS Matrix telemetry & ambient backdrops, multi-tab threads, checkpoints/rollback, prompt queue, rate-limit handoff, and `MockAdapter`.
- [ ] **Phase 2 — `t3code` Audit & Live Backend Bridge**: SubQ Savant audit of `pingdotgg/t3code`, `T3ProtocolAdapter`, native Rust Git/Editor/Daemon commands, and live iPhone monitoring via **T3 Code iOS + Tailscale**.
- [ ] **Phase 3 — Multi-Agent Delta Handoff & SubQ Integration**: Isolated `/api/zeta/*` endpoints, SQLite session & compact state journal, SubQ Savant/Snap integration, and Git worktrees per thread.
- [ ] **Phase 4 — Detached `ZetaDaemon` & Installer Packaging**: Shared ACP + native CLI drivers, `seq`-based resumable event journal, and signed `.exe` releases.

---

<div align="center">
  <sub>Engineered for speed, clarity, and calm focus.</sub>
</div>
