# ZetaCode — Architecture Overview

## 1. Architectural Decisions (Synthesized from Zeron + T3 Code)

1. **Desktop UI Stack:** **Tauri v2 (Rust) + React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Zustand**.
   - Delivers native desktop efficiency (~40–80 MB RAM, tiny binary) without the multi-year maintenance cost of a custom GPU/Luau renderer.
2. **Decoupled UI & Engine (Zeron Pattern):**
   - The Tauri desktop window is a pure client that talks to a local detached daemon over localhost WebSocket (`127.0.0.1`).
   - Closing or hot-reloading ZetaCode's window NEVER kills running agent CLIs or terminals.
3. **Swappable Backend via Adapter Pattern:**
   - The UI depends strictly on `src/core/contracts/` (`AgentBackendAdapter`, `AgentEvent`, `HarnessCapabilities`).
   - We evolve the backend in phases without rewriting UI:
     - **Phase 1:** `MockAdapter` (complete UI/UX & responsive polish).
     - **Phase 2:** `T3ProtocolAdapter` (forked T3 Code server preserving T3 protocol → native T3 iOS app works out of the box for both PCs).
     - **Phase 3:** `ZetaDaemon` (our own Rust or Bun/TS daemon with shared ACP driver + native drivers + durable SQLite journal + multi-agent delta handoff + optional T3-compatible bridge).

```text
┌────────────────────────────────────────────────────────────────────┐
│                  ZetaCode Desktop (Tauri v2 + Rust)                │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  React 19 + Tailwind v4 + Zustand (Responsive Mobile → 4K)   │  │
│  │  Sidebar | Chat | File Cards | Diffs | Handoff | Settings    │  │
│  └─────────────────────────────┬────────────────────────────────┘  │
│                                │ Typed Contracts                   │
│  ┌─────────────────────────────▼────────────────────────────────┐  │
│  │                 AgentBackendAdapter Layer                    │  │
│  │    [MockAdapter]  |  [T3ProtocolAdapter]  |  [ZetaDaemon]    │  │
│  └─────────────────────────────┬────────────────────────────────┘  │
│                                │                                   │
│  ┌─────────────────────────────▼────────────────────────────────┐  │
│  │   Rust Core (Tauri Commands): FS, Open in Editor, Window     │  │
│  └──────────────────────────────────────────────────────────────┘  │
└────────────────────────────────┬───────────────────────────────────┘
                                 │ Localhost WebSocket (JSON-RPC)
                                 ▼
┌────────────────────────────────────────────────────────────────────┐
│            Detached Local Engine / Daemon (Survives UI Close)      │
│  • Normalized Harness layer (Native drivers + shared ACP driver)   │
│  • Resumable event journal (seq-based replay) + SQLite persistence │
│  • Git worktrees per session + file change watcher                 │
│  • Compact Context State + Delta Handoff + SubQ helper hooks       │
│  • Optional T3-compatible endpoint → Native iOS companion app      │
└────────────────────────────────────────────────────────────────────┘
```

### Project-less Quick Chats
A thread may have `projectId = ""`. The daemon resolves its working directory as
`thread.worktreePath → project.path → ~/.zetacode/scratchpad`, so agents never run in the
daemon's own install folder. The sidebar groups these threads under **Quick Chats**.

### Windows process hygiene
Every background child process must be spawned without a console window: Rust uses the
`silent_command()` helper (`CREATE_NO_WINDOW`), and the daemon passes `windowsHide: true`
to `Bun.spawn` / `Bun.spawnSync`. Only user-initiated flows (e.g. `gh auth login`) may open a terminal.

## 2. Core Data Contracts (`src/core/contracts/`)

### Harness Capabilities (Capability-Driven UI)
```ts
export interface HarnessCapabilities {
  id: string;
  displayName: string;
  supportsSteering: boolean;
  supportsPlan: boolean;
  supportsWorktrees: boolean;
  reasoningLevels: string[];
  accessModes: ("supervised" | "auto-accept-edits" | "auto" | "full-access")[];
}
```

### Normalized `AgentEvent` Stream (Zeron Pattern)
Every driver translates its CLI output into one discriminated union:
- `session_started` (`threadId`, `provider`, `sessionId`, `seq`)
- `text_delta` (`blockId`, `delta`, `seq`)
- `reasoning_delta` (`blockId`, `delta`, `seq`)
- `tool_call` (`callId`, `name`, `summary`, `status`, `seq`)
- `tool_result` (`callId`, `exitCode`, `output`, `diff?`, `seq`)
- `file_changed` (`path`, `kind: "created" | "modified" | "deleted"`, `additions`, `deletions`, `seq`)
- `approval_requested` (`requestId`, `title`, `description`, `options`, `seq`)
- `context_usage` (`usedTokens`, `maxTokens`, `cachedTokens`, `seq`)
- `handoff_completed` (`fromProvider`, `toProvider`, `mode: "compact" | "delta"`, `tokensSent`, `seq`)
- `turn_completed` (`status: "completed" | "interrupted" | "error"`, `error?`, `seq`)

### Multi-Agent Same-Thread Handoff Model
Each `Thread` stores:
- `providerSessions: Record<ProviderId, LiveSessionRef>` — keeps each provider's native session alive.
- `compactState: CompactContextState` — ~1.5k–3k token structured summary (`goal`, `decisions`, `touchedFiles`, `nextStep`).
- On switch **A → B**: B receives `compactState` (tiny cost).
- On return **B → A**: A resumes its live session and receives only the **delta** of what B changed.
