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
`thread.worktreePath → project.path → ~/.zetacode/scratchpad/<threadId>`: each quick chat gets its
own folder, so parallel chats never overwrite each other and agents never run in the daemon's own
install folder. The sidebar groups these threads under **Quick Chats**.

### Chronological transcript & activity rails
The daemon starts a new text/reasoning block whenever the agent resumes after a tool call or
file edit, and persists the full ordered block list (text, reasoning, tools with output, file
changes, subagents), so live and reloaded chats look the same.

`buildTranscriptSegments()` (`src/features/chat/transcriptSegments.ts`) splits a message into
`text → activity → text` segments. Each activity segment keeps its rows in chronological order;
an `Edit`/`Write` call is deduplicated against the file change it produced.
`ActivityRail.tsx` renders each segment Zeron-style:
- **Summary line:** e.g. "edited 1 file · read 1 file · ran 1 command · called 1 tool".
- **Rows by tool category:** `Edited`, `Read`, `Searched`, `Ran`, `Fetched`, `Used <tool>`, with
  the agent's reasoning shown between rows.
- **Live state:** a Matrix strip with a timer while the segment is the newest one being worked on.

The parser's tool `summary` is the call's most telling argument: command, file, pattern, URL
or query.

### Subagents in the same chat
Parsers flag delegated runs (Claude `Task`/`Agent`, OpenCode `task`) on `tool_call` events via
`subagent: { agentType, description }`; calls made inside a subagent carry `parentCallId`
(Claude's `parent_tool_use_id`), and a subagent's own streamed prose is dropped from the main
answer. The UI renders each subagent as a `SubagentCard` with its nested steps, and the composer's
`RunningSubagentsTray` lists the ones still working while the turn runs.

### Windows process hygiene
Every background child process must be spawned without a console window: Rust uses the
`silent_command()` helper (`CREATE_NO_WINDOW`), and the daemon passes `windowsHide: true`
to `Bun.spawn` / `Bun.spawnSync`. Only user-initiated flows (e.g. `gh auth login`) may open a terminal.

### Chat attachments
`src/features/chat/composerAttachments.ts` defines the composer's attachments and their wire
format. Everything is plain text in the prompt so every provider understands it without special
support:
- Long pastes (> 1500 chars or > 25 lines) become a chip and are sent verbatim inside
  `<pasted_text name=… lines=…>` blocks.
- Ctrl+V images are saved by `save_chat_attachment` to `~/.zetacode/attachments/` and listed as
  local paths under "Attached images (local files — open them to view):".
- Pasted or dropped paths (native Tauri drag-drop carries real paths) and URLs become file/link
  chips listed as references.

`parseUserMessage` reverses the format so sent messages render as clickable chips: image
preview, full pasted text, open file (project files in the inspector, others with the OS) or link.
Agent replies turn inline paths, URLs and markdown links into the same chips (`MessageRefs.tsx`).

### Provider accounts: official sign-in only
ZetaCode never asks for provider emails or passwords. "Add account" creates an isolated
profile under `~/.zetacode/profiles/<provider>/<id>` and opens the provider's own login
(`claude auth login`, `codex login`, `gemini`, `opencode auth login`) with the provider's
config env var (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME`, `OPENCODE_CONFIG_DIR`)
pointing at it (`src-tauri/src/provider_auth.rs`). Identity (email/plan) is read back from the
CLI's own state and polled until sign-in completes. The CLI's existing default login appears as a
non-removable "system" account. Every profile path from the UI is canonicalised and must live
under `~/.zetacode/profiles`.

### Connections & device identity
Settings → Connections manages GitHub CLI accounts (`gh auth status/switch/logout`) and the
global git identity. The user and machine names shown in the UI come from `get_device_info`
(`useDeviceStore`), never from hardcoded strings.

### One-click provider install & fresh PATH
"Install" in Settings → Providers calls `install_provider_cli` (`src-tauri/src/provider_install.rs`),
which only uses official channels:
- **Windows:** winget (`Anthropic.ClaudeCode`, `OpenAI.Codex`, `Anomaly.OpenCode`,
  `Google.AntigravityCLI`). npm-only CLIs (Gemini) install Node.js LTS through winget first if needed.
- **macOS/Linux:** the vendors' install scripts (Claude, OpenCode), otherwise `npm -g`.

An `UNSUPPORTED:` error makes the UI open the vendor's download page instead.
Installers change the OS PATH, not the running app's, so `refresh_path()` re-reads it (Windows
registry user + machine PATH; common bin dirs on macOS/Linux, which matters for Finder-launched
apps) and `silent_command()` passes it to every child process. The daemon does the same in
`resolveProviderBinary()`, so new CLIs work without restarting anything.

`detect_editors` reports which of VS Code, Cursor, Zed and Antigravity are installed; onboarding
preselects one the user actually has.

### ACP agents (Agent Client Protocol)
Any ACP-compatible agent runs without a dedicated driver.

**Adding an agent.** Settings → Providers → Add provider → **ACP Registry** offers two ways:
- **Official registry:** lists `cdn.agentclientprotocol.com/registry/v1/latest/registry.json`.
  The daemon (`daemon/src/acp/acpAgents.ts`) installs an agent by preferring this platform's
  prebuilt binary: it downloads it, verifies its sha256, extracts it with `tar`, and stores it
  under `~/.zetacode/acp/<id>/<version>`. If there is no binary it falls back to `npx` or `uvx`.
- **Local ACP command:** the user types a command, e.g. `gemini --acp`.

Agents are saved in `~/.zetacode/acp-agents.json` and appear as harnesses with id `acp:<id>`.
The frontend uses the optional `AcpAgentsApi` on the adapter contract.

**Running a chat.** `AcpRunnerManager` (`daemon/src/acp/acpRunner.ts`) speaks JSON-RPC 2.0 over
newline-delimited stdio, with one agent process and session per chat kept alive between turns:
- Calls `initialize` → `session/new`, or `session/load` after a daemon restart, then
  `session/prompt` for each turn and `session/cancel` on interrupt.
- If the agent requires sign-in (`auth_required`), it calls `authenticate` with an agent-driven
  method. If the agent only offers terminal sign-in, it explains how to sign in instead.
- Maps `session/update` events onto the normalized event stream:
  - message and thought chunks become text and reasoning;
  - tool calls and their updates become activity rows (kind → Read/Edit/Grep/Bash/…);
  - diffs and `fs/write_text_file` writes become file changes;
  - plan updates become reasoning text, usage updates become context usage, and available
    commands become slash commands.
- `session/request_permission` becomes an approval card. An answer that isn't one of the
  offered options is sent as `cancelled`, never as approval.
- File writes are confined to the chat's working folder. Terminals are not advertised.

### Background health check
`useProviderHealthCheck` re-detects provider CLIs, sign-ins and ACP agents every
`providerHealthIntervalSec` (Settings → Providers → Advanced; default 300 s, 0 disables it).
It skips runs while the window is hidden.

### In-app self-update
`install_app_update` (`src-tauri/src/app_updater.rs`) updates ZetaCode without the signed Tauri
updater plugin (signing is deferred). It downloads this platform's asset from the latest GitHub
release, checks it against the `sha256` digest GitHub publishes for every asset, and streams
`app-update-progress` events to `AppUpdateButton`. It then starts a detached helper and quits.
The helper waits for the app's process to exit, installs, and relaunches:
- Windows: the NSIS installer runs with `/P /UPDATE /R`.
- macOS: the `.app` bundle is replaced from `ZetaCode_<arch>.app.tar.gz`.
- Linux AppImage: the file at `$APPIMAGE` is swapped.

A `.deb` install needs root, so the command answers `UNSUPPORTED:<release url>` and the UI
opens the release page instead.

### Drafts, GitHub linking and clone folder
- **Drafts:** a thread that never received a message (still titled "New thread") is a draft.
  The app keeps one ready so the composer works, but `isDraftThread()` keeps drafts out of the
  sidebar. Wizard imports add projects without opening chats.
- **GitHub linking:** a `gh` login found on the PC is only offered ("Use this account" /
  "Sign in with another account"). Repos are listed only after the user confirms
  (`githubLinked` setting).
- **Clone folder:** `cloneParentDir` is shared by the wizard, Add project and
  Settings → Projects (empty = `~/Projects`).

### Models: "default" means the CLI decides
`src/core/harnesses.ts` is the built-in harness catalogue. Each harness offers `default`
(no `--model` flag; the CLI uses its own configured/latest model) plus only ids the CLI really
accepts (e.g. Claude's `opus`/`sonnet`/`haiku` aliases). `explicitModel()` in the daemon's
`providerSpecs.ts` drops the flag for `default`/`auto`. Threads stored with ids a harness no
longer offers are mapped to its default on load (`resolveHarnessModel`).

### Safe defaults & persisted-state migrations
Third-party MCP servers and SubQ `/analyze` are opt-in. Persisted Zustand stores carry a
`version` + `migrate` (`zetacode-settings-v1` v1, `zetacode-providers-v1` v3) that clean up
state written by older builds; see `daemon/src/__tests__/defaults.test.ts`.

### Localisation
Short shared labels use typed keys (`useT()` in `src/lib/i18n.ts`). Long-form copy uses
gettext-style `tx("English text")` with the Spanish catalogue in `src/lib/i18n-es-text.ts`;
missing entries fall back to English. `tx` is not a hook, so `App` re-keys the main layout on
language change to re-render every label (the onboarding uses `useT()` and is not re-keyed,
so changing language there keeps the current step).

### Webview security
`tauri.conf.json` sets a CSP: scripts only from the bundle, no objects or form posts,
connections to IPC, the local daemon and HTTP(S)/WS(S) (providers, GitHub, T3 servers), frames
for the inspector's browser panel. Inline styles are allowed, and Tauri's nonce injection is
disabled for `style-src` (`dangerousDisableAssetCspModification`) so `'unsafe-inline'` keeps working.

### Support & uninstall
Settings → About → "Copy diagnostics" produces a report without emails, paths or project names.
The Windows uninstaller removes `~/.zetacode` only when "Delete the application data" is ticked
and it is not an update (`src-tauri/nsis/hooks.nsh`).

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
