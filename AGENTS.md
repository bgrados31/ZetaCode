# ZetaCode — Engineering Rules & Agent Guidelines

> **Every AI agent and contributor MUST follow these rules on every change.**
> Do not bypass these standards for speed. Keep the codebase clean, modular, fast, and maintainable.

---

## 1. Product Vision & Core Principles
- **ZetaCode** is a local-first, high-performance **ADE (Agent Development Environment)** built as a native desktop app (**Tauri v2 + Rust**) with a responsive UI (**React 19 + TypeScript + Vite + Tailwind CSS v4**).
- **Local-first & Single-user per PC:** Each user runs their own local instance with their own projects, SQLite database, and agent credentials. No required cloud server.
- **UI Philosophy:** Ultra-clean, calm, high-contrast minimal interface inspired by Zeron's clarity, combined with practical chat utilities from T3 Code (clickable created/modified file cards, inline diffs, Git worktree awareness, interactive approval cards, and multi-agent switching in the same thread via compact state + delta handoff).
- **Separated UI & Engine (Zeron Lesson #1):** The desktop UI window and the agent engine/daemon are decoupled over local WebSocket/JSON-RPC. Closing or hot-reloading the UI window MUST NOT kill running agent sessions.
- **UI First, Swappable Organs:** The UI NEVER talks directly to a specific CLI or vendor format. Everything goes through typed contracts (`src/core/contracts/`) and an adapter layer (`src/core/adapters/`) so we can start with `MockAdapter`, connect a T3-compatible server (for native iOS companion compatibility), and later swap in our own `ZetaDaemon` without rewriting UI components.

---

## 2. Tech Stack (Locked)
- **Desktop Shell:** Tauri v2 (Rust) — minimal RAM (~40–80 MB), native window chrome, native OS file/editor integration.
- **Frontend:** React 19 + TypeScript (strict mode) + Vite 8 + Tailwind CSS v4.
- **State Management:** Zustand (atomic selectors only — never subscribe a component to an entire store).
- **Icons:** `lucide-react`.
- **Package Manager & Local Runtime:** Bun (`bun install`, `bun run dev`, `bun run build`, `bun run tauri dev`).

---

## 3. Responsive Design Rules (Mandatory: Mobile 360px → Ultrawide 4K)
Every screen, panel, modal, and component MUST work seamlessly across all viewport sizes:
- **Mobile (`< 640px`, base classes):** Single-column layout, slide-over drawer for sidebar, touch-friendly tap targets (`min-h-10` / `40px+`), bottom composer sticky with safe-area padding.
- **Tablet (`sm:` 640px – `md:` 768px):** Collapsible sidebar + full chat workspace.
- **Desktop (`lg:` 1024px – `xl:` 1280px):** Persistent resizable sidebar + main workspace + optional right inspector (diffs, file tree, git, context state).
- **Large / Ultrawide (`2xl:` 1536px+):** Constrain readable chat prose (`max-w-3xl` / `max-w-4xl` centered inside fluid workspace) while allowing side-by-side diff/file inspector panels to expand gracefully.
- **No horizontal overflow:** Never use fixed pixel widths that break narrow viewports. Always use `min-w-0` and `overflow-hidden` / `truncate` on flex/grid children.

---

## 4. Tailwind CSS v4 & Design System Rules (Zeron-Inspired Discipline)
- **Semantic Tokens Only:** NEVER hardcode raw hex colors (`#060606`, `#8b7cf6`, `bg-zinc-900`) inside components. Always use semantic CSS custom properties mapped in `@theme` inside `src/styles/tokens.css` (e.g., `bg-bg`, `bg-shell`, `bg-card`, `bg-raised`, `text-ink`, `text-muted`, `text-faint`, `text-accent`, `border-edge`).
- **Concentric Corners & Strict Spacing Scale:**
  - Follow the 4px spacing scale (`4, 8, 12, 16, 24, 32, 48, 64` + fine `2px`/`10px` control steps).
  - Always keep nested border radii concentric: `innerRadius = outerRadius - padding` (e.g. `rounded-xl` (`12px`) container with `p-1` (`4px`) wraps `rounded-lg` (`8px`) items).
- **Theme-Ready & Contrast-Safe:** Every surface and ink adapts via `[data-theme="..."]` CSS variables. Themes are **data-only** (JSON palettes + VS Code theme import) with automatic contrast enforcement (4.5:1 primary text, 3:1 muted/borders).
- **Class Discipline:**
  - Group classes logically: Layout → Sizing → Spacing → Surface/Border → Typography → Interactive/Transitions.
  - Use a `cn()` helper (`clsx` + `tailwind-merge`) for conditional classes.
  - Extract typed variants (`cva`-style recipes) into `src/components/ui/` primitives (Button, Badge, Card, Panel, Input, Kbd, Drawer) instead of duplicating long class strings.
- **Component Workbench:** Maintain an internal `/gallery` or Design Preview view to inspect UI primitives side-by-side in Dark & Light modes.

---

## 5. React 19 & Performance Rules
- **Strict TypeScript:** No `any`, no `@ts-ignore` without explicit justification. Use discriminated unions for events, agent states, and message blocks.
- **Data Mutates In-Place (Never Remount on Data Changes):**
  - Always use stable IDs as React `key` (`key={item.id}`), NEVER derive keys from mutable text/content.
  - Use atomic Zustand selectors (`useStore((s) => s.threads[id]?.status)`) so high-frequency token streaming only re-renders the active streaming block.
  - Keep components small and focused (< 150 lines ideally); memoize markdown/code/diff blocks and virtualize long transcripts.
- **Capability-Driven UI (No Provider Hardcoding):** Never write `if (provider === 'claude')` in UI components. Always check declared `HarnessCapabilities` (`supportsSteering`, `supportsPlan`, `reasoningLevels`, `supportsWorktrees`).
- **Feature-Based Folder Structure:**
  ```text
  src/
    app/            # App shell, routing, providers
    components/ui/  # Pure reusable UI primitives (Button, Badge, Modal, etc.)
    features/       # Domain modules: sidebar, chat, files, diffs, git, settings, handoff
    core/
      contracts/    # Pure TypeScript interfaces (Thread, Message, AgentEvent, HarnessAdapter)
      adapters/     # MockAdapter, T3ServerAdapter, ZetaDaemonAdapter
      store/        # Zustand slices
    styles/         # tokens.css, themes.css, globals.css
  ```

---

## 6. Rust / Tauri v2 Rules (`src-tauri/`)
- Keep Tauri commands thin, typed, and async (`#[tauri::command]`) returning `Result<T, AppError>`.
- Never block the main UI thread with filesystem scans, Git commands, or child process I/O — always use async tasks (`tokio` / `tauri::async_runtime`).
- Validate and canonicalize all file paths passed from the frontend before reading/writing/opening in external editors.
- Follow least-privilege Tauri v2 capabilities (`src-tauri/capabilities/`).

---

## 7. API, Engine & Multi-Agent Contract Rules
- **Normalized Event Stream:** Every agent harness translates its native wire format (stream-json, JSON-RPC, SSE, ACP) into a single normalized `AgentEvent` union (`SessionStarted`, `TextDelta`, `ReasoningDelta`, `ToolCall`, `ToolResult`, `FileChanged`, `ApprovalRequested`, `ContextUsage`, `TurnCompleted`, `Error`).
- **ACP First for Broad Compatibility:** When building our own engine (`ZetaDaemon`), implement a shared ACP driver first for ACP-compatible agents, plus native drivers only where needed.
- **T3 iOS Compatibility Rule (Phase 2):** When using a T3 server fork, never break existing T3 WebSocket/HTTP protocol messages; place ZetaCode-specific features under isolated namespaces (`/api/zeta/*` or `zeta:*` events).
- **Compact Context Handoff:** Switching providers inside the same thread MUST pass a compact structured state (~1.5k–3k tokens) + delta on return, never blindly re-sending raw 100k+ token logs.
- **Durable & Resumable:** Agent runs and command queues should be journaled with sequence numbers (`seq`) so UI reconnects or restarts recover cleanly without losing output.

---

## 8. Documentation & Code Hygiene
- Update `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, or `docs/PLAN.md` whenever a core contract, folder convention, or architectural decision changes.
- Every public contract interface and non-obvious Rust command gets concise JSDoc / rustdoc comments explaining *why*, not *what*.
- Keep commits atomic and verify `bun run build` (and `cargo check` when touching `src-tauri/`) passes with zero warnings before finishing a task.
- **Large Context / Repo Research (Mandatory SubQ Delegation):** Whenever a task requires reading large codebases, external reference repositories (e.g., `t3code`, `opencode`, `zeron`), massive logs, or extensive documentation (> ~20 files or large single dumps), DO NOT bloat the primary agent's context window. Delegate the read-only research/audit to a subagent using **OpenCode with SubQ Savant** (`harness: "opencode"`, `model: "opencode/subq-savant-1.4-free"` or the user's configured SubQ Savant model) and consume its structured report.
