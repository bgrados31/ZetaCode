# ZetaCode — Master Development Plan

> **Goal:** Build a fast, calm, local-first desktop ADE for two independent PC users (each running their own instance + own iPhone monitoring), combining **Zeron's visual clarity & clean architecture** with **T3 Code's chat utilities & iOS companion compatibility**, plus **multi-agent delta handoff** and **SubQ integration**.

---

## Phase 0 — Foundation & Rules (DONE ✅)
- [x] Scaffold **Tauri v2 (Rust) + React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Zustand + Lucide Icons** with Bun.
- [x] Verify `bun run build` passes cleanly.
- [x] Connect **SubQ Savant** in OpenCode for large-repo subagent research.
- [x] Analyze `zeronsh/zeron` architecture with SubQ Savant.
- [x] Establish permanent rules (`AGENTS.md`), architecture (`docs/ARCHITECTURE.md`), and Zeron-inspired design tokens (`docs/DESIGN_SYSTEM.md`).

---

## Phase 1 — Design System, Theme Engine & UI Skeleton (MockAdapter) (DONE ✅)
**Goal:** Complete, responsive, clickable "skeleton + paint" running natively in `bun run tauri dev`.
1. **Design Tokens & Theme System (`src/styles/tokens.css`):**
   - Map all semantic tokens (`bg`, `shell`, `card`, `raised`, `terminal`, `edge`, `ink`, `muted`, `faint`, `accent`, `success`, `warning`, `danger`) for Dark & Light modes.
   - Add `cn()` utility + contrast helper + reusable primitives in `src/components/ui/` (Button, Badge, Card, Input, Kbd, Drawer, Modal, Tooltip, SplitPane).
2. **Core Contracts & MockAdapter (`src/core/contracts/`, `src/core/adapters/mock.ts`):**
   - Implement typed contracts (`Project`, `Thread`, `Message`, `MessageBlock`, `AgentEvent`, `HarnessCapabilities`, `CompactContextState`).
   - Realistic `MockAdapter` with simulated streaming, tool calls, clickable file changes, approval cards, and provider handoff simulation.
3. **App Shell & Responsive Layout (360px Mobile → 4K Ultrawide):**
   - Clean Zeron-inspired sidebar (projects grouped by Git repo, thread status indicators: working / waiting / awaiting input / done, search/filter).
   - Main chat workspace with centered readable prose (`max-w-3xl` / `max-w-4xl`), sticky composer, provider/model/reasoning selector, and live context meter.
   - Right inspector panel (toggleable on desktop, sheet on mobile) for **Diffs**, **Changed Files**, and **Compact Context State**.
4. **T3-Style Chat Utilities:**
   - Clickable **File Change Cards** (created/modified/deleted + `+N / -M` pills) → click opens inline Diff Inspector or opens file in external editor.
   - Interactive **Approval / Question Cards** directly in the thread.
   - **Provider Switch / Handoff Pill** inside the same thread showing compact/delta token count.
5. **Settings Screen (Zeron-Inspired):**
   - Appearance (Dark/Light/System, accent color, density, VS Code theme import placeholder).
   - Agents & Providers (harnesses, default model, reasoning effort, handoff token budget).
   - Workspace & Editor (default editor, worktrees).
   - Remote / Mobile (local server status, Tailscale / T3 iOS pairing).
   - Keyboard Shortcuts (`Ctrl+K`, `Ctrl+B`, `Ctrl+J`, `Ctrl+N`).

---

## Phase 2 — `t3code` SubQ Audit & Live Backend Bridge (IN PROGRESS — Ready for Live PC + iOS Pairing)
**Goal:** Connect real "organs" without rewriting the UI, unlocking native iPhone support.
1. [x] Launch **OpenCode (SubQ Savant)** subagent to inspect `pingdotgg/t3code` → saved full spec in `docs/T3_PROTOCOL.md`.
2. [x] Implement `T3ProtocolAdapter` (`src/core/adapters/t3.ts`) translating Effect RPC v2 wire events into ZetaCode's normalized `AgentEvent` stream + live backend switcher & server probe in Settings.
3. [x] Wire Tauri v2 Rust commands (`src-tauri/src/lib.rs`) for:
   - Opening files/folders in user's preferred editor (`code`, `cursor`, `antigravity`, `zed`).
   - Native folder picker & GitHub clone for adding projects.
   - Live `git diff` sync & isolated Git worktree create/remove.
   - Automatic System PATH CLI scanner (`detect_installed_providers`), isolated `~/.zetacode/runtimes/` install/uninstall, and multi-account `~/.zetacode/profiles/` isolation.
4. [x] Build real deterministic `CompactContextState` + Delta Handoff builder (`src/core/handoff/deltaBuilder.ts`).
5. [ ] Test end-to-end on PC + **T3 Code iOS app** over Tailscale (pairing walkthrough ready whenever user connects).

---

## Phase 3 — Multi-Agent Delta Handoff & SubQ Integration
**Goal:** Switch seamlessly between Claude Code, Codex, OpenCode, and SubQ inside the same chat without burning tokens.
1. Add isolated `/api/zeta/*` endpoints + SQLite tables for:
   - Live per-provider session references (`providerSessions`).
   - Structured `CompactContextState` (~1.5k–3k tokens) + delta builder.
2. Integrate **SubQ Savant** ("Analyze full repo / logs" action) and **SubQ Snap** (cheap status/stuck detector + short mobile summaries).
3. Add **Git Worktree per Thread** toggle for safe parallel agent execution.

---

## Phase 4 — Optional Custom Engine (`ZetaDaemon`) & Packaging for Both PCs
**Goal:** Full ownership of CLI orchestration + effortless updates on both PCs.
1. Build our own lightweight detached daemon (`ZetaDaemon` in Rust or Bun/TS) with:
   - Shared **ACP driver** (`antigravity`, `devin`, `grok`, `hermes`, etc.) + native drivers (`claude`, `codex`, `opencode`).
   - Resumable `seq`-based event journal.
   - T3-compatible bridge endpoint (to keep using the native iOS app) + PWA fallback.
2. Package clean `.exe` installer via `bun run tauri build` + 1-command update script for both PCs.
