# T3 Code Protocol Audit for ZetaCode Phase 2

**Repository audited:** `pingdotgg/t3code` at commit `4cf5a21959a864e427b32ad3c3f442f25f49942c`  
**Scope:** wire protocol, server endpoints, event shapes, and iOS compatibility for implementing `src/core/adapters/t3.ts` against `src/core/contracts/types.ts`.

**Primary source-of-truth files in the T3 repo**

| Area | File |
|---|---|
| HTTP API surface | `packages/contracts/src/environmentHttp.ts` |
| WebSocket RPC surface | `packages/contracts/src/rpc.ts`, `apps/server/src/ws.ts` |
| Auth / scopes / pairing | `packages/contracts/src/auth.ts`, `apps/server/src/auth/EnvironmentAuth.ts` |
| Orchestration wire | `packages/contracts/src/orchestrationV2.ts` |
| Diff wire | `packages/contracts/src/checkpointDiff.ts` |
| Projects wire | `packages/contracts/src/project.ts` |
| Pairing URL format | `packages/shared/src/remote.ts` |
| Client connection runtime | `packages/client-runtime/src/connection/*`, `authorization/remote.ts` |
| Architecture docs | `docs/internals/01_architecture.md`, `05_remote.md`, `04_environment-auth.md`, `06_t3-connect.md` |
| The T3 iOS app | `apps/mobile` (Expo / React Native, using `packages/client-runtime` and `packages/contracts`) |

---

## 1. Server Architecture & Default Ports

### Process model

- `apps/server` is an Effect/TypeScript HTTP + WebSocket server. It owns provider processes, terminals, Git, checkpoints, SQLite state, and project files.
- Desktop bundles a server; web and mobile are clients. The native T3 iOS app (`apps/mobile`, Expo React Native) talks to the server through the same `packages/client-runtime` connection layer as web/desktop. There is no separate iOS-only server API.
- Each connection joins **one client to one environment** over HTTP and WebSocket. Direct LAN, Tailscale, SSH, and T3 Connect only change the route; the wire protocol is identical.

### Ports and binding

- **Default server port: `3773`** (`apps/server/src/config.ts`, `DEFAULT_PORT = 3773`).
- Desktop backend: fixed `3773` (`DEFAULT_DESKTOP_BACKEND_PORT = 3773`).
- CLI/web: tries `3773`; if occupied, it auto-selects another port (`selectAutomaticPort`).
- Override: `t3 serve --port <n>`.
- Host binding:
  - Desktop: `127.0.0.1`.
  - Web/CLI: loopback by default; `--lan` binds `0.0.0.0` (private-network listener).
  - `--host <addr>` overrides (e.g. a Tailnet IP).
- **T3 Connect** uses `cloudflared` outbound TCP/UDP **7844** to Cloudflare; the T3 server itself still listens on `3773`. The relay is not in the data path.
- **Tailscale HTTPS**: `tailscale serve` maps HTTPS `443` to the local server; the Tailnet MagicDNS hostname is just another route.

### Pairing / auth mechanism

- The environment issues its own sessions and enforces scopes. A T3 Connect relay token is never an environment login.
- Bootstrap credentials are one-time pairing credentials (`AuthPairingCredentialResult`: `id`, `credential`, optional `label`, `expiresAt`, optional `purpose`, optional `access`).
- Pairing URL format (`packages/shared/src/remote.ts`):
  - Direct: `http://host:3773/pair?token=<credential>` (token may also be in the fragment).
  - Hosted web: `https://app.t3.codes/...?...&host=<backend>&...` with `#token=<credential>` in the fragment.
  - App deep link wrapper: `t3code://pair?pairingUrl=<url-encoded pairing URL>` (QR code / iOS deep link).
- Manual entry: host + pairing code. Pairing codes are 12 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`.
- The client first fetches `GET /.well-known/t3/environment` to read the `ExecutionEnvironmentDescriptor` (environment ID, label, platform, protocol version, capabilities), then exchanges the bootstrap credential at `POST /oauth/token`.
- Token exchange request is `application/x-www-form-urlencoded`:
  - `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`
  - `subject_token=<pairing credential>`
  - `subject_token_type=urn:t3:params:oauth:token-type:environment-bootstrap`
  - `requested_token_type=urn:ietf:params:oauth:token-type:access_token`
  - optional `scope`, `client_label`, `client_device_type`, `client_os`
- Response (`AuthAccessTokenResult`): `{ access_token, issued_token_type, token_type: "Bearer" | "DPoP", expires_in, scope }`.
- DPoP: `Authorization: DPoP <token>` plus a `DPoP` proof header. Bearer: `Authorization: Bearer <token>`.
- Paired devices stay signed in while active; sessions unused for 30 days must re-pair.
- T3 Connect adds cloud identity (Clerk) and device approval on top; direct LAN/Tailscale pairing does not need it.

---

## 2. Exact HTTP & WebSocket Endpoints

### 2.1 HTTP endpoints

All authenticated endpoints accept `Authorization: Bearer <token>` or `Authorization: DPoP <token>` + `DPoP: <proof>`.

| Method | Path | Purpose / key params |
|---|---|---|
| GET | `/.well-known/t3/environment` | `ExecutionEnvironmentDescriptor` (no auth) |
| GET | `/api/auth/session` | Current session state / auth descriptor / scopes |
| POST | `/api/auth/browser-session` | `{ credential }` â†’ browser cookie session |
| POST | `/oauth/token` | OAuth token exchange / renewal |
| POST | `/api/auth/websocket-ticket` | Mint WS ticket (legacy, valid for either use) |
| POST | `/api/auth/websocket-ticket/:use` | `:use` = `rpc` or `media` |
| POST | `/api/auth/pairing-token` | Create a pairing credential (requires `access:write`) |
| POST | `/api/auth/pairing-links/revoke` | Revoke pairing link |
| POST | `/api/auth/clients/revoke` | Revoke client session |
| POST | `/api/auth/clients/revoke-others` | Revoke other sessions |
| POST | `/api/auth/connect-devices/approve` | Approve T3 Connect device |
| POST | `/api/auth/connect-devices/revoke` | Revoke T3 Connect device |
| GET | `/api/projects` | `ProjectSnapshot { projects, updatedAt }` |
| POST | `/api/projects/mutate` | `ProjectMutation` â†’ `Project` |
| GET | `/api/orchestration/shell` | Shell snapshot; requires `x-t3-orchestration-protocol: 2`; query `omitIdleSubagents`, `omitOlderSettled`, `resumeFrom`, `compactShell`, `compactIds` |
| GET | `/api/orchestration/threads/:threadId` | `OrchestrationV2ThreadDetailSnapshot` |
| GET | `/api/orchestration/threads/:threadId/transcript` | `OrchestrationV2ThreadTranscript` |
| GET | `/api/orchestration/threads/:threadId/bounded` | Bounded snapshot; query `deferWork`, `deferTurns`, `compactTurnItems`, `dedupeBodies`, `compactIds`, `compactItemBodies`, `pruneOffWindowMessages` |
| GET | `/api/orchestration/threads/:threadId/history` | History page; query `cursor`, `throughEntryId`, `view`, `deferWork`, `deferTurns`, `detach`, `dedupeBodies`, `compactIds`, `compactItemBodies` |
| POST | `/api/pull-requests/diff` | PR diff |
| GET/POST | `/api/voice/*` | Speech synthesis, transcription, model management |
| POST | `/api/connect/link-proof` | T3 Connect link proof |
| POST | `/api/connect/relay-config` | Relay config |
| GET | `/api/connect/link-state` | Link state |
| POST | `/api/connect/reachability` | Reachability check |
| POST | `/api/connect/unlink` | Unlink |
| POST | `/api/connect/preferences` | Connect preferences |
| POST | `/api/connect/live-activity-preference` | Live activity preference |
| POST | `/api/t3-connect/health` | Relay health |
| POST | `/api/t3-connect/mint-credential` | Relay credential mint |
| POST | `/api/peer-link/client-pairing` | Peer-link client pairing |
| POST/PUT/PATCH/GET | `/api/hooks/:hookId/:token` | Automation webhooks |
| GET | `/api/assets/*` | Signed asset URLs |
| POST | `/api/attachments/upload/*` | Attachment upload |
| GET | `/api/preview/tunnel/*` | Desktop preview loopback tunnel |
| GET | `/api/device-hub/*` | Device hub |
| GET/POST | `/mcp` | MCP endpoint (OAuth PKCE; `mcp-client` audience) |
| GET | `/oauth/mcp/authorize`, `/oauth/mcp/*` | MCP OAuth flow |

Error envelope (HTTP): `{ code, reason?, traceId }` with codes `invalid_request`, `auth_invalid`, `insufficient_scope`, `operation_forbidden`, `not_found`, `connect_approval_pending`, `internal_error`.

### 2.2 WebSocket endpoint

```
GET /ws?orchestrationProtocol=2&wsTicket=<ticket>[&dpop=<proof>]
```

- `orchestrationProtocol=2` is **mandatory**. Missing/mismatched â†’ HTTP `426` with `{ code: "orchestration_protocol_incompatible", orchestrationProtocolVersion: 2 }`.
- `wsTicket` is minted via `POST /api/auth/websocket-ticket/rpc`.
- DPoP clients also send `dpop=<proof>` in the query (WebSocket cannot set headers).
- Platforms whose WebSocket supports headers may send `Authorization: Bearer <token>` directly instead of a ticket.
- Optional client metadata query params: `clientSurface`, `clientAppVersion`, `clientDeviceType`, `clientOs`, `clientOsMajorVersion`, `clientDeviceModel`, `clientBrowser`, `clientWebDeployment`, `connectionMethod`, `clientCapabilities`.
- Optional socket flow control: `socketAckWindow` (server sends chunks up to a window; client replies with `Ack`).

### 2.3 WebSocket framing / envelope format

This is **not JSON-RPC**. T3 uses **Effect RPC** with `RpcSerialization.layerJson` over WebSocket: one JSON envelope per WebSocket text frame.

Envelope tags:

```json
{"_tag":"Request","id":"1","tag":"orchestration.subscribeThread","payload":{...},"headers":[]}
{"_tag":"Chunk","requestId":"1","values":[{...}]}
{"_tag":"Exit","requestId":"1","exit":{"_tag":"Success","value":{...}}}
{"_tag":"Exit","requestId":"1","exit":{"_tag":"Failure","cause":[{"_tag":"Fail","error":{...}}]}}
{"_tag":"Defect","defect":{...}}
{"_tag":"Ack","requestId":"1"}
{"_tag":"Interrupt","requestId":"1"}
{"_tag":"Ping"}
{"_tag":"Pong"}
{"_tag":"Eof"}
```

- `id` / `requestId` may be string or number.
- Streaming RPCs (`stream: true`) return many `Chunk` values and one terminal `Exit`.
- `headers` is an array of `[name, value]` tuples.
- Application-level **sequence numbers** live inside the payloads, not the envelope: each shell/thread stream item has `sequence`, snapshots have `snapshotSequence`, and resume uses `afterSequence`.

### 2.4 Key WebSocket method tags

```
orchestration.subscribeShell
orchestration.subscribeThread
orchestration.dispatchCommand
orchestration.getThreadProjection
orchestration.getThreadFamily
orchestration.getThreadTitles
orchestration.getThreadLinkMetadata
orchestration.getWorktreeThreadIds
orchestration.getOlderSettledThreads
orchestration.getArchivedShellSnapshot
orchestration.getTurnItem
orchestration.getTurnDiff
orchestration.getFullThreadDiff
orchestration.searchThreads
orchestration.searchThread
orchestration.searchThreadStream
orchestration.launchThread
orchestration.forceStopThread
orchestration.stopWorkflow
orchestration.subscribeCommandOutput
orchestration.subscribePromptSuggestion
projects.listEntries / listIgnoredFiles / readFile / searchContents / searchEntries / writeFile / mutate / ensureScratch / createNew / createFromThread
threads.moveWorkspace
vcs.pull / refreshStatus / listRefs / createWorktree / removeWorktree / createRef / switchRef / init
git.runStackedAction / resolvePullRequest / preparePullRequestThread
review.getBranchCommits / getDiffPreview / getDiffFileContents
terminal.open / attach / observe / write / resize / clear / close
preview.open / resize / adjust / close / list / ...
server.getConfig / getSettings / updateSettings / probe / ...
provider.auth.* / provider.install.* / provider.mcpSignIn.*
peerLinks.* / threadHandoff.*
workflows.* / scheduledTasks.* / pullRequests.* / issues.*
```

---

## 3. Exact Wire Event Types

### 3.1 Shell subscription (`orchestration.subscribeShell`)

Input (`OrchestrationV2SubscribeShellInput`): `afterSequence?`, `httpSnapshotFallback?`, `knownProjectIdentities?`, `requestCompletionMarker?`, `omitIdleSubagents?`, `omitOlderSettled?`, `compactShell?`, `compactIds?`, `acceptShellDeltas?`.

Output `OrchestrationV2ShellStreamItem`, discriminated by `kind`:

| `kind` | Payload |
|---|---|
| `synchronized` | optional `throughSequence` |
| `snapshot-required` | none |
| `cursor` | `sequence` |
| `snapshot` | `snapshot { schemaVersion, snapshotSequence, projects[], threads[], archivedThreads[] }`, optional `resolvedRepositoryIdentityRoots`, `compactShell`, `idTable` |
| `project.updated` | `sequence`, `project` (`OrchestrationProjectShell`) |
| `project.removed` | `sequence`, `projectId` |
| `thread.updated` | `sequence`, `location: "active" \| "archive"`, `thread` (`OrchestrationV2ThreadShell`) |
| `thread.patched` | `sequence`, `location`, `threadId`, `patch` |
| `thread.removed` | `sequence`, `location`, `threadId` |

### 3.2 Thread subscription (`orchestration.subscribeThread`)

Input: `threadId`, `afterSequence?`, `requestCompletionMarker?`, `acceptBoundedSnapshot?`, `acceptDeferredWork?`, `acceptDeferredTurns?`, `acceptCompactTurnItems?`, `acceptDedupedBodies?`, `acceptCompactIds?`, `acceptTextDeltas?`, `acceptCompactItemBodies?`, `acceptPrunedOffWindowMessages?`.

Output `OrchestrationV2ThreadStreamItem`, discriminated by `kind`:

| `kind` | Payload |
|---|---|
| `synchronized` | none |
| `snapshot` | `snapshotSequence`, `projection` (`OrchestrationV2ThreadProjection`), optional `historyCursor`, `hasMoreHistory`, `latestLocalTurnOrdinal`, `turnItemsOmitLocalVisible`, `idTable` |
| `event` | `sequence`, `event` (`OrchestrationV2DomainEvent`) |
| `text-delta` target `message` | `sequence`, `id: MessageId`, optional `mirrorItemId`, `offset`, `chunk`, `occurredAt`, optional `updatedAt`, `mirrorUpdatedAt`, `done` |
| `text-delta` target `turn-item` | `sequence`, `id: TurnItemId`, `offset`, `chunk`, `occurredAt`, optional `updatedAt`, `done` |
| `text-delta` target `plan` | `sequence`, `id: PlanId`, optional `mirrorItemId`, `offset`, `chunk`, `occurredAt`, optional `mirrorUpdatedAt` |
| `unknown-event` | `sequence`, `eventType` (older clients skip it and advance the cursor) |

`OrchestrationV2ThreadProjection` contains `thread`, `runs`, `attempts`, `nodes`, `subagents`, `providerSessions`, `providerThreads`, `providerTurns`, `runtimeRequests`, `messages`, `plans`, `turnItems`, `checkpointScopes`, `checkpoints`, `contextHandoffs`, `contextTransfers`, `visibleTurnItems`, `updatedAt`.

### 3.3 Domain event types (`OrchestrationV2DomainEvent`)

Each event has base fields `id`, `threadId`, optional `runId`, `nodeId`, `driver`, `providerInstanceId`, `rawEventId`, and `occurredAt`, plus `type` and `payload`.

```
thread.created
thread.archived / thread.unarchived / thread.deleted
thread.settled / thread.unsettled / thread.snoozed / thread.unsnoozed
thread.pinned / thread.unpinned / thread.pin-reordered / thread.active-reordered
thread.auto-settle-set / thread.tags-updated / thread.tool-overrides-updated
thread.visited / thread.marked-unread / thread.metadata-updated
thread.pull-request-synced / thread.issue-synced
thread.runtime-mode-updated / thread.interaction-mode-updated
thread.model-selection-updated / thread.provider-switched
thread.guest-share-updated / thread.visit-recorded
thread.pull-request-link-updated
run.created / run.updated / run.background-work-cancelled / run.output-submitted
run-attempt.created / run-attempt.updated
node.updated
subagent.updated
provider-session.attached / provider-session.updated / provider-session.detached
provider-thread.updated
provider-turn.updated
runtime-request.updated
message.updated
turn-item.updated
plan.updated
checkpoint-scope.created / checkpoint.captured / checkpoint.rollback-requested
context-handoff.updated
context-transfer.created / context-transfer.updated
```

### 3.4 Turn item types (`OrchestrationV2TurnItem`)

All carry base fields: `id`, `threadId`, `runId`, `nodeId`, `providerThreadId`, `providerTurnId`, `nativeItemRef`, `parentItemId`, `ordinal`, `status` (`idle|pending|running|waiting|completed|failed|cancelled|interrupted`), `title`, `startedAt`, `completedAt`, `updatedAt`, optional `deferredWork`, `toolNonExecutionKind`, `toolSurface`, `toolIcon`, `toolSource`.

Types: `notification`, `user_message`, `assistant_message`, `reasoning`, `proposed_plan`, `todo_list`, `user_input_request`, `file_change`, `command_execution`, `file_search`, `web_search`, `approval_request`, `checkpoint`, `run_interrupt_request`, `run_interrupt_result`, `system_notice`, `error`, `compaction`, `handoff`, `fork`, `thread_created`, `secret_request`, `link_request`, `feedback_request`, `handoff_request`, `subagent`, `dynamic_tool`.

Key payload fields:

- `assistant_message`: `messageId`, `text`, `streaming`, `phase?`, `attachments?`, `textOmitted?`
- `reasoning`: `text`, `streaming`, `textOmitted?`
- `command_execution`: `input`, `output?`, `outputOmitted?`, `outputIndicatesFailure?`, `exitCode?`, `monitor?`
- `file_change`: `fileName`, `additions?`, `deletions?`, `diffStr?`, `oldStr?`, `newStr?`, `changes?: [{ operation, path, oldPath?, fileType?, mimeType? }]`
- `approval_request`: `requestId`, `requestKind` (`command|file-read|file-change|mcp-elicitation|permission`), `prompt?`, `reason?`, `fullAccessOverride?`, `appName?`, `pushHooks?`, `options?: [{ decision, label, warning? }]`
- `user_input_request`: `requestId`, `questions[]`, `questionAnswer?`, `responseMode?`
- `error`: `failure { class, message, code, retryable, resetAt?, verificationUrl? }`, `retry?`
- `checkpoint`: `checkpointId`, `scopeId`, `files[]`, `filesTotal?`, `filesOmitted?`
- `handoff`: `contextHandoffId`, `fromProviderThreadIds`, `toProviderThreadId`, `fromProviderInstanceIds`, `toProviderInstanceId`, `strategy`, `summary?`

### 3.5 Commands (`orchestration.dispatchCommand`)

Input is `OrchestrationV2Command`; output `{ sequence }`.

**Projects & threads CRUD**

```json
{"type":"thread.create","commandId":"...","threadId":"...","projectId":"...","title":"...","modelSelection":{"instanceId":"claude","model":"..."},"runtimeMode":"full-access","interactionMode":"default","branch":null,"worktreePath":null}
{"type":"thread.delete","commandId":"...","threadId":"...","onlyIfUnused":false}
{"type":"thread.archive","commandId":"...","threadId":"..."}
{"type":"thread.unarchive","commandId":"...","threadId":"..."}
{"type":"thread.metadata.update","commandId":"...","threadId":"...","title":"..."}
```

Project create/update/delete go through `projects.mutate` / `POST /api/projects/mutate`:

```json
{"type":"project.create","commandId":"...","projectId":"...","title":"...","workspaceRoot":"C:\\repo"}
{"type":"project.update","commandId":"...","projectId":"...","title":"...","autoPull":true}
{"type":"project.delete","commandId":"...","projectId":"...","force":false}
```

**Send message / steer**

```json
{"type":"message.dispatch","commandId":"...","threadId":"...","messageId":"...","text":"...","attachments":[],"modelSelection":{"instanceId":"claude","model":"..."},"dispatchMode":{"type":"start_immediately"}}
```

`dispatchMode` variants: `defer_start`, `steer_active` (`targetRunId`), `restart_active` (`targetRunId`), `queue_after_active`, `start_immediately`.

**Interrupt**

```json
{"type":"thread.stop","commandId":"...","threadId":"...","reason":"...","stopDelegatedTasks":true}
{"type":"run.interrupt","commandId":"...","threadId":"...","runId":"...","reason":"...","holdQueue":false}
```

Also RPC `orchestration.forceStopThread`.

**Approval / user input response**

```json
{"type":"runtime-request.respond","commandId":"...","threadId":"...","requestId":"...","decision":"accept","feedback":"...","answers":{...},"attachmentsByQuestionId":{...}}
{"type":"thread.user-input.dismiss","commandId":"...","threadId":"...","requestId":"..."}
```

`decision` values: `accept`, `acceptForSession`, `acceptAlways`, `decline`, `cancel`.

**Switch provider / model / mode**

```json
{"type":"thread.model-selection.set","commandId":"...","threadId":"...","modelSelection":{"instanceId":"codex","model":"..."}}
{"type":"provider.switch","commandId":"...","threadId":"...","modelSelection":{"instanceId":"codex","model":"..."}}
{"type":"thread.runtime-mode.set","commandId":"...","threadId":"...","runtimeMode":"auto"}
{"type":"thread.interaction-mode.set","commandId":"...","threadId":"...","interactionMode":"plan"}
```

`ModelSelection = { instanceId: ProviderInstanceId, model: string, options?: ProviderOptionSelections }`.

### 3.6 File changes, Git diffs, worktrees

Live file changes arrive as `turn-item.updated` with payload type `file_change`, and checkpoints as `checkpoint.captured` / `turn-item.updated` type `checkpoint`.

Diffs are pulled via RPC:

```json
// orchestration.getTurnDiff
{"threadId":"...","fromTurnCount":0,"toTurnCount":3,"ignoreWhitespace":false}
// result: { threadId, fromTurnCount, toTurnCount, diff, repositories?: [{ name, repositoryPath, relativePath, diff }] }

// orchestration.getFullThreadDiff
{"threadId":"...","toTurnCount":3,"ignoreWhitespace":false}
```

Worktrees:

```json
{"type":"thread.create", "...":"...", "branch":"feature/x", "worktreePath":"C:\\work\\repo-feature-x"}
{"type":"thread.metadata.update","commandId":"...","threadId":"...","worktreePath":"...","expectedWorktreePath":"..."}
```

Plus `vcs.createWorktree`, `vcs.removeWorktree`, `vcs.switchRef`, `vcs.listRefs`, `vcs.pull`, `vcs.refreshStatus`, `git.runStackedAction`, `review.getDiffPreview`, `review.getDiffFileContents`.

---

## 4. Mapping Table to ZetaCode `AgentEvent`

Reference: `C:\Users\Bryan\Desktop\ZetaCode\src\core\contracts\types.ts`.

Important finding: the current `AgentEvent` union has **no `error` variant**. The prompt lists `error`, but the actual contract ends at `turn_completed`. Provider failures must be folded into `turn_completed { status: "error", error }` or surfaced through `rate_limited` / thread status until the union is extended.

### 4.1 CRUD â†’ `AgentBackendAdapter` methods

| ZetaCode adapter method | T3 source |
|---|---|
| `listProjects()` | `GET /api/projects` â†’ `ProjectSnapshot.projects`, or shell snapshot `projects` |
| `addProject(input)` | `POST /api/projects/mutate` `{ type: "project.create", commandId, projectId, title, workspaceRoot }` |
| `listThreads()` | `orchestration.subscribeShell` snapshot `threads` / `archivedThreads`, or `orchestration.searchThreads` |
| `createThread(input)` | `orchestration.dispatchCommand` `{ type: "thread.create", ... }` or `orchestration.launchThread` |
| `getThreadMessages(threadId)` | `orchestration.subscribeThread` snapshot `projection.messages` + `projection.turnItems`; or `GET /api/orchestration/threads/:id/transcript` |
| `sendMessage(input)` | `{ type: "message.dispatch", ... }` |
| `interruptThread(threadId)` | `{ type: "thread.stop", ... }` or `{ type: "run.interrupt", ... }` |
| `respondToApproval(threadId, requestId, optionId)` | `{ type: "runtime-request.respond", requestId, decision: optionId }` |
| `switchProvider(threadId, toProvider, toModel)` | `{ type: "thread.model-selection.set" }` or `{ type: "provider.switch" }` |
| `subscribe(listener)` | `orchestration.subscribeShell` + per-thread `orchestration.subscribeThread` |

Field mapping for a T3 thread shell â†’ ZetaCode `Thread`:

| ZetaCode `Thread` | T3 `OrchestrationV2ThreadShell` |
|---|---|
| `id` | `id` |
| `projectId` | `projectId` |
| `title` | `title` |
| `status` | `status` (`idle` or `OrchestrationV2RunStatus`) â†’ `ThreadStatus` |
| `branch` | `branch` (nullable) |
| `worktreePath` | `worktreePath` |
| `activeProvider` | `modelSelection.instanceId` (fallback `providerInstanceId`) |
| `activeModel` | `modelSelection.model` |
| `reasoningLevel` | encode from `modelSelection.options` |
| `accessMode` | `runtimeMode` (`approval-required` â†’ `supervised`) |
| `planMode` | `interactionMode === "plan"` |
| `updatedAt` | `updatedAt` |
| `contextUsage` | from `providerThreads[].contextUsage` or shell patch |

### 4.2 Streaming events

| T3 wire source | ZetaCode `AgentEvent` | Field mapping |
|---|---|---|
| `provider-session.attached` (`event` payload `OrchestrationV2ProviderSession`) | `session_started` | `threadId` = event.threadId, `provider` = `providerInstanceId`, `sessionId` = payload.id, `seq` = stream `sequence` |
| `text-delta` target `message` | `text_delta` | `messageId` = `id`, `blockId` = `mirrorItemId ?? id`, `delta` = `chunk`, `seq` = `sequence` |
| `text-delta` target `turn-item` where tracked item type is `reasoning` | `reasoning_delta` | `messageId` = parent message or `id`, `blockId` = `id`, `delta` = `chunk`, `seq` = `sequence` |
| `text-delta` target `turn-item` where tracked item type is `assistant_message` | `text_delta` | `blockId` = `id`, `delta` = `chunk` |
| `text-delta` target `plan` | `text_delta` (or ignore) | `blockId` = `id`; ZetaCode has no plan block in `AgentEvent` |
| `turn-item.updated` type `assistant_message` (`streaming: true`) | `text_delta` fallback when the server does not send deltas | `delta` = full `text` (replace strategy), `blockId` = item.id |
| `turn-item.updated` type `reasoning` | `reasoning_delta` fallback | `delta` = `text` |
| `turn-item.updated` type `command_execution`, status `running`/`pending` | `tool_call` | `callId` = item.id, `name` = `"command_execution"`, `summary` = `input`, `status` = `"running"` |
| `turn-item.updated` type `command_execution`, status `completed`/`failed` | `tool_result` | `callId` = item.id, `exitCode` = `exitCode ?? (outputIndicatesFailure ? 1 : 0)`, `output` = `output ?? ""` |
| `turn-item.updated` type `dynamic_tool` | `tool_call` â†’ `tool_result` | `callId` = item.id, `name` = `toolName ?? "dynamic_tool"`, `summary` = JSON of `input`, `output` = JSON of `output` |
| `turn-item.updated` type `file_change` | `file_changed` | `FileChange { id: item.id, path: fileName, kind: changes[0].operation â†’ created/modified/deleted, additions: additions ?? 0, deletions: deletions ?? 0, diff: diffStr ?? "" }` |
| `turn-item.updated` type `approval_request` | `approval_requested` | `ApprovalRequest { requestId, kind: "approval", title: prompt ?? requestKind, description: reason ?? "", commandPreview: prompt, options: options.map(o => ({ id: o.decision, label: o.label, description: o.warning })), status: "pending" }` |
| `turn-item.updated` type `user_input_request` | `approval_requested` | `kind: "question"`, `title` = first question text, `options` = derived answers, `allowCustomInput: true` |
| `runtime-request.updated` | `approval_requested` (upsert/resolve) | Map request `id`, `kind`, status; resolve when answered |
| `provider-thread.updated` with `contextUsage` | `context_usage` | `usedTokens` = `contextUsage.usedTokens`, `maxTokens` = `contextUsage.maxTokens ?? 0`, `cachedTokens` = `contextUsage.cachedInputTokens ?? 0` |
| `context-handoff.updated` status `ready` | `handoff_completed` | `fromProvider` = `fromProviderThreadIds[0]`, `toProvider` = `toProviderThreadId`, `mode` = strategy contains `"delta"` ? `"delta"` : `"compact"`, `tokensSent` = estimate from `summaryText`, `compactState` = `{ goal, decisions, touchedFiles, nextStep, estimatedTokens, updatedAt }` |
| `turn-item.updated` type `error` with `failure.class === "usage_limit"` | `rate_limited` | `provider` = event.providerInstanceId, `model` = current model, `resetLabel` = `failure.resetAt ?? ""` |
| `thread.updated` / shell with `usageLimitResetAt` | `rate_limited` (thread-level) | `resetLabel` from `usageLimitResetAt` |
| `run.updated` status `completed` | `turn_completed` | `status: "completed"` |
| `run.updated` status `interrupted` / `cancelled` | `turn_completed` | `status: "interrupted"` |
| `run.updated` status `failed` | `turn_completed` | `status: "error"`, `error` = run failure message |
| `turn-item.updated` type `error` (non-usage-limit) | `turn_completed` (`status: "error"`) until an `error` event exists | `error` = `failure.message` |
| `thread.created` | no direct event; hydrate `Thread` | â€” |
| `thread.deleted` | remove thread from store | â€” |
| `checkpoint.captured` | no direct event; feed `changedFiles` / diff panel | â€” |

Notes:

- `seq` must be the stream item's `sequence` (or `snapshotSequence` for snapshots). ZetaCode's `seq` is used for reconnect/replay.
- Reasoning text deltas do not carry the item type. The adapter must maintain a map `turnItemId â†’ type` from `turn-item.updated` and use it to classify `text-delta` as `text_delta` vs `reasoning_delta`.
- `session_started` is best derived from `provider-session.attached`; `thread.created` alone has no `sessionId`.
- T3 `RuntimeMode` maps to ZetaCode `AccessMode`: `approval-required` â†’ `supervised`, then `auto-accept-edits`, `auto`, `full-access` unchanged.

---

## 5. iOS Compatibility Rules

The T3 iOS app is `apps/mobile` (Expo React Native) and consumes `packages/client-runtime` + `packages/contracts`. Compatibility therefore means **wire compatibility with orchestration protocol 2**, not a separate Swift API.

### Must remain untouched (frozen ABI)

1. **Paths and methods**
   - `/.well-known/t3/environment`
   - `/api/auth/*`, `/oauth/token`, `/oauth/mcp/*`, `/mcp`
   - `/api/projects`, `/api/projects/mutate`
   - `/api/orchestration/shell`, `/threads/:threadId`, `/transcript`, `/bounded`, `/history`
   - `/api/assets/*`, `/api/attachments/upload/*`
   - `/ws`
2. **`/ws` handshake**
   - `orchestrationProtocol=2` gate and the `426` response shape.
   - `wsTicket` + `dpop` query params.
3. **Envelope format**
   - Effect RPC `_tag` values (`Request`, `Chunk`, `Exit`, `Defect`, `Ack`, `Interrupt`, `Ping`, `Pong`, `Eof`).
   - One JSON envelope per WS frame.
4. **All existing WS method tags** (`orchestration.*`, `projects.*`, `vcs.*`, `git.*`, `terminal.*`, `server.*`, etc.). Never rename or repurpose one.
5. **Stream item discriminators**
   - Shell: `synchronized`, `snapshot-required`, `cursor`, `snapshot`, `project.updated`, `project.removed`, `thread.updated`, `thread.patched`, `thread.removed`.
   - Thread: `synchronized`, `snapshot`, `event`, `text-delta`, `unknown-event`.
6. **Domain event `type` strings and turn item `type` strings** listed in Â§3. Existing clients decode known types strictly and skip unknown ones via `unknown-event`; changing an existing type's payload shape breaks them.
7. **Auth semantics**
   - Scope names, `Authorization` scheme (`Bearer` / `DPoP`), DPoP proof binding, session cookie behavior, 30-day idle expiry.
8. **Pairing formats**
   - `/pair?token=...`, `t3code://pair?pairingUrl=...`, 12-character pairing codes.
9. **Sequence semantics**
   - Monotonic `sequence` per stream, `snapshotSequence`, resume via `afterSequence`, and cursor commit only after applying an item.

### Safe extension points for ZetaCode

- **HTTP namespace:** `/api/zeta/*` (new routes only; never intercept or alter existing paths).
- **WS method namespace:** new method tags prefixed `zeta.` (e.g. `zeta.getContextState`), registered as additional members of the RPC group. Never change the meaning of an existing tag.
- **WS event namespace:** new thread stream item `kind` values prefixed `zeta.` or new domain event `type` values prefixed `zeta.`. Older clients must be able to skip them (the `unknown-event` path advances the cursor by `sequence`).
- **Query params / headers:** `zeta*` query params or `x-zeta-*` headers.
- **Capability negotiation:** advertise ZetaCode features through the `ExecutionEnvironmentDescriptor.capabilities` object and the `clientCapabilities` query param. This is how T3 already evolves the protocol without breaking old clients (`compactShell`, `acceptTextDeltas`, `shellThreadFamilies`, `wsAckWindow`, etc.).
- **Additive fields only:** new object fields must be optional (`Schema.optionalKey` / `Schema.optional`) and old fields must never change type or meaning.
- **Protocol versioning:** if a breaking change is unavoidable, introduce a new orchestration protocol version and negotiate it. Do not silently change protocol 2.

### Practical adapter rules

- Pin against `ORCHESTRATION_PROTOCOL_VERSION = 2` and the `x-t3-orchestration-protocol: 2` header for HTTP snapshots.
- Preserve the T3 `Request`/`Chunk`/`Exit` envelope exactly; ZetaCode-specific logic belongs in payload handling, not framing.
- Treat `snapshot` as authoritative hydration and `event`/`text-delta` as incremental application keyed by `sequence`.
- Do not derive React keys from mutable text; use T3 IDs (`threadId`, `messageId`, `TurnItemId`, `ProviderSessionId`).
- Keep the T3 iOS app's pairing URL, token exchange, and `/ws` upgrade untouched; ZetaCode extensions should be invisible to a stock T3 client.
- Because the iOS app is the same React Native client stack, any change that keeps `packages/contracts` forward/backward compatible keeps iOS compatible. Any change that renames a path, method tag, discriminator, or required field breaks it.
