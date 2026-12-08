import { create } from "zustand";
import { playSignalCue } from "../../lib/sound";
import {
  createGitCheckpointNative,
  createLocalGitWorktree,
  ensureLocalDaemon,
  getLocalGitDiffs,
  isTauriRuntime,
  restoreGitCheckpointNative,
  sendOsNotificationNative,
} from "../../lib/tauri";
import { useSettingsStore } from "./useSettingsStore";
import { defaultAdapter } from "../adapters/mock";
import { ZetaDaemonAdapter } from "../adapters/daemon";
import { T3ProtocolAdapter } from "../adapters/t3";
import { buildCompactHandoff } from "../handoff/deltaBuilder";
import type {
  AccessMode,
  AddProjectInput,
  AgentBackendAdapter,
  AgentEvent,
  HarnessCapabilities,
  Message,
  Project,
  ProviderId,
  SlashCommandDef,
  Thread,
} from "../contracts/types";
import { resolveHarnessModel } from "../harnesses";
import { tx } from "../../lib/i18n";

/** Older builds stored invented model ids; map them to one the harness really offers. */
function withValidModel(thread: Thread, harnesses: HarnessCapabilities[]): Thread {
  const harness = harnesses.find((h) => h.id === thread.activeProvider);
  const model = resolveHarnessModel(harness, thread.activeModel);
  return model === thread.activeModel ? thread : { ...thread, activeModel: model };
}

export type AppView = "chat" | "settings" | "gallery";
export type ToolInspectorTab =
  | "terminal"
  | "git"
  | "files"
  | "search"
  | "browser"
  | "sidechat"
  | "context";
export type InspectorTab = "launcher" | "diff" | ToolInspectorTab;
export type SettingsSectionId =
  | "general"
  | "appearance"
  | "notifications"
  | "projects"
  | "archived"
  | "providers"
  | "connections"
  | "mcp"
  | "workspace"
  | "terminal"
  | "remote"
  | "shortcuts"
  | "about";

export interface QueuedPrompt {
  id: string;
  text: string;
  createdAt: string;
}

export interface ComposerSnippet {
  id: string;
  label: string;
  sourceKind: "file" | "diff" | "terminal" | "chat";
  content: string;
}

interface ZetaState {
  adapter: AgentBackendAdapter;
  initialized: boolean;

  harnesses: HarnessCapabilities[];
  providerCommands: Record<string, SlashCommandDef[]>;
  projects: Project[];
  threads: Record<string, Thread>;
  threadOrder: string[];
  messagesByThread: Record<string, Message[]>;

  activeView: AppView;
  settingsSection: SettingsSectionId;
  activeThreadId: string | null;
  openTabIds: string[];
  searchQuery: string;

  // Responsive layout state
  mobileSidebarOpen: boolean;
  desktopSidebarCollapsed: boolean;
  sidebarWidth: number;
  inspectorOpen: boolean;
  inspectorExpanded: boolean;
  inspectorWidth: number;
  inspectorTab: InspectorTab;
  inspectorPulseSeq: number;
  selectedFilePath: string | null;
  openInspectorFiles: string[];
  openInspectorTabs: ToolInspectorTab[];
  commandPaletteOpen: boolean;
  addProjectModalOpen: boolean;
  toastMessage: string | null;
  queuedPromptsByThread: Record<string, QueuedPrompt[]>;
  composerSnippets: ComposerSnippet[];
  pendingDraftAppend: { seq: number; text: string } | null;

  // Actions
  init: () => Promise<void>;
  switchBackend: (
    mode: "mock" | "daemon" | "t3",
    baseUrl?: string,
    authToken?: string,
    silent?: boolean,
  ) => Promise<boolean>;
  setActiveView: (view: AppView) => void;
  openSettings: (section?: SettingsSectionId) => void;
  selectThread: (threadId: string) => Promise<void>;
  closeTab: (threadId: string) => void;
  closeOtherTabs: (threadId: string) => void;
  closeTabsToRight: (threadId: string) => void;
  /** Re-reads harnesses from the backend (e.g. after adding or removing an ACP agent). */
  refreshHarnesses: () => Promise<void>;
  createThread: (projectId?: string) => Promise<void>;
  renameThread: (threadId: string, title: string) => void;
  togglePinThread: (threadId: string) => void;
  toggleArchiveThread: (threadId: string) => void;
  forkThread: (threadId: string) => Promise<void>;
  deleteThread: (threadId: string) => void;
  addProject: (input: AddProjectInput, openNewThread?: boolean) => Promise<Project>;
  renameProject: (projectId: string, name: string) => void;
  updateProjectAppearance: (projectId: string, icon?: string, color?: string) => void;
  removeProject: (projectId: string) => void;
  setSearchQuery: (q: string) => void;

  setMobileSidebarOpen: (open: boolean) => void;
  toggleDesktopSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;
  toggleInspectorExpanded: () => void;
  setInspectorWidth: (width: number) => void;
  openFileInInspector: (filePath: string) => void;
  closeInspectorFile: (filePath: string) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  closeInspectorTab: (tab: ToolInspectorTab) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAddProjectModalOpen: (open: boolean) => void;
  showToast: (msg: string) => void;
  appendToComposerDraft: (text: string) => void;
  clearPendingDraftAppend: () => void;
  addComposerSnippet: (snippet: Omit<ComposerSnippet, "id">) => void;
  removeComposerSnippet: (id: string) => void;
  clearComposerSnippets: () => void;

  // Thread composer actions
  sendMessage: (content: string) => Promise<void>;
  syncThreadGitDiffs: (threadId: string) => Promise<number>;
  enqueuePrompt: (threadId: string, content: string) => void;
  removeQueuedPrompt: (threadId: string, queueId: string) => void;
  sendQueuedPromptNow: (threadId: string, queueId: string) => Promise<void>;
  forkThreadFromMessage: (threadId: string, messageId: string) => Promise<void>;
  regenerateMessage: (threadId: string, assistantMessageId: string) => Promise<void>;
  openSnippetInInspector: (title: string, lang: string, code: string) => void;
  rollbackAndEditMessage: (threadId: string, messageId: string, newContent: string) => Promise<void>;
  restoreGitCheckpoint: (threadId: string, hash: string) => Promise<void>;
  compactThreadContext: (threadId: string) => Promise<void>;
  fetchProviderCommands: (providerId: ProviderId, projectPath?: string) => Promise<void>;
  resumeWithProviderAfterLimit: (threadId: string, blockId: string, toProvider: ProviderId) => Promise<void>;
  interruptActiveThread: () => Promise<void>;
  respondToApproval: (threadId: string, requestId: string, optionId: string) => Promise<void>;
  switchThreadProvider: (threadId: string, providerId: ProviderId) => Promise<void>;
  setThreadAccount: (threadId: string, accountId: string) => void;
  setThreadModel: (threadId: string, modelId: string) => void;
  setThreadReasoning: (threadId: string, level: string) => void;
  setThreadAccessMode: (threadId: string, mode: AccessMode) => void;
  toggleThreadPlanMode: (threadId: string) => void;

  // Normalized event handler
  applyEvent: (event: AgentEvent) => void;
}

let unsubscribeAdapter: (() => void) | null = null;
let toastTimer: number | null = null;

interface BufferedDelta {
  type: "text_delta" | "reasoning_delta";
  threadId: string;
  messageId: string;
  blockId: string;
  delta: string;
}

const pendingDeltas = new Map<string, BufferedDelta>();
let deltaFlushRafId: number | null = null;

/**
 * Tail-first O(1) delta append: 99.9% of streaming tokens target the latest assistant message,
 * avoiding full-array scans on long 100+ message transcripts.
 */
function applyDeltaToMessages(
  msgs: Message[],
  messageId: string,
  blockId: string,
  blockType: "text" | "reasoning",
  delta: string,
): Message[] {
  let targetIdx = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].id === messageId) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) return msgs;

  const target = msgs[targetIdx];
  let blockIdx = -1;
  for (let j = target.blocks.length - 1; j >= 0; j--) {
    if (target.blocks[j].id === blockId) {
      blockIdx = j;
      break;
    }
  }

  let nextBlocks: Message["blocks"];
  if (blockIdx === -1) {
    nextBlocks = [...target.blocks, { id: blockId, type: blockType, content: delta }];
  } else {
    const existing = target.blocks[blockIdx];
    if (existing.type !== blockType) return msgs;
    nextBlocks = target.blocks.slice();
    nextBlocks[blockIdx] = { ...existing, content: existing.content + delta };
  }

  const nextMsgs = msgs.slice();
  nextMsgs[targetIdx] = { ...target, blocks: nextBlocks };
  return nextMsgs;
}

function maybeNotifyOs(title: string, body: string) {
  if (!isTauriRuntime()) return;
  if (!useSettingsStore.getState().osNotifications) return;
  if (typeof document !== "undefined" && !document.hidden && document.hasFocus()) {
    return;
  }
  void sendOsNotificationNative(title, body).catch(() => {});
}

/**
 * A chat the user opened but never sent a message to (the first send renames it). The app keeps
 * one ready so the composer always works, but drafts are not listed as conversations.
 */
export function isDraftThread(t: Thread): boolean {
  return t.title === "New thread" && !t.pinned && !t.archived;
}

export const useZetaStore = create<ZetaState>((set, get) => ({
  adapter: defaultAdapter,
  initialized: false,

  harnesses: [],
  providerCommands: {},
  projects: [],
  threads: {},
  threadOrder: [],
  messagesByThread: {},

  activeView: "chat",
  settingsSection: "appearance",
  activeThreadId: null,
  openTabIds: [],
  searchQuery: "",

  mobileSidebarOpen: false,
  desktopSidebarCollapsed: false,
  sidebarWidth: 264,
  inspectorOpen: false,
  inspectorExpanded: false,
  inspectorWidth: 420,
  inspectorTab: "diff",
  inspectorPulseSeq: 0,
  selectedFilePath: null,
  openInspectorFiles: [],
  openInspectorTabs: ["terminal", "git"],
  commandPaletteOpen: false,
  addProjectModalOpen: false,
  toastMessage: null,
  queuedPromptsByThread: {},
  composerSnippets: [],
  pendingDraftAppend: null,

  init: async () => {
    if (get().initialized) return;

    // In the native Tauri desktop app, always boot & connect to the real local ZetaDaemon (:3774)
    // (or configured T3 server) with startup retries so production installs never fall into Mock demo data.
    if (isTauriRuntime()) {
      const settings = useSettingsStore.getState();
      if (settings.backendMode === "t3" && settings.tailscaleAddress) {
        const ok = await get().switchBackend("t3", settings.tailscaleAddress, settings.t3AuthToken);
        if (ok) return;
      }

      // Ensure detached zeta-daemon binary is running, then wait briefly while SQLite + HTTP bind
      await ensureLocalDaemon(3774).catch(() => false);
      for (let attempt = 0; attempt < 10; attempt++) {
        const ok = await get().switchBackend("daemon", "http://127.0.0.1:3774", undefined, true);
        if (ok) {
          if (settings.backendMode !== "daemon") {
            settings.setBackendMode("daemon");
          }
          return;
        }
        await new Promise((r) => window.setTimeout(r, 300));
      }

      // Even if daemon failed to bind after 3s, keep a clean empty production state instead of demo mockup threads
      const harnesses = await defaultAdapter.listHarnesses();
      set({
        initialized: true,
        adapter: new ZetaDaemonAdapter("http://127.0.0.1:3774"),
        harnesses,
        projects: [],
        threads: {},
        threadOrder: [],
        activeThreadId: null,
        openTabIds: [],
        messagesByThread: {},
        selectedFilePath: null,
        openInspectorFiles: [],
        inspectorOpen: false,
      });
      get().showToast(tx("Starting local ZetaDaemon (:3774)… retry in Settings → General if needed"));
      return;
    }

    const adapter = get().adapter;

    if (unsubscribeAdapter) unsubscribeAdapter();
    unsubscribeAdapter = adapter.subscribe((event) => {
      get().applyEvent(event);
    });

    const [harnesses, projects, threadList] = await Promise.all([
      adapter.listHarnesses(),
      adapter.listProjects(),
      adapter.listThreads(),
    ]);

    const threads: Record<string, Thread> = {};
    const threadOrder: string[] = [];
    for (const t of threadList) {
      threads[t.id] = withValidModel(t, harnesses);
      threadOrder.push(t.id);
    }

    const firstId = threadOrder[0] ?? null;
    const firstMessages = firstId ? await adapter.getThreadMessages(firstId) : [];

    set({
      initialized: true,
      harnesses,
      projects,
      threads,
      threadOrder,
      activeThreadId: firstId,
      openTabIds: threadOrder.slice(0, 2),
      messagesByThread: firstId ? { [firstId]: firstMessages } : {},
      selectedFilePath: firstId ? threads[firstId]?.changedFiles[0]?.path ?? null : null,
      openInspectorFiles: firstId
        ? threads[firstId]?.changedFiles.map((f) => f.path) ?? []
        : [],
      // Auto-open inspector on wide desktop screens if there are changed files
      inspectorOpen: typeof window !== "undefined" && window.innerWidth >= 1280,
    });
  },

  switchBackend: async (mode, baseUrl, authToken, silent = false) => {
    const nextAdapter =
      mode === "t3"
        ? new T3ProtocolAdapter({
            baseUrl: baseUrl ?? "http://127.0.0.1:3773",
            authToken,
          })
        : mode === "daemon"
          ? new ZetaDaemonAdapter(baseUrl ?? "http://127.0.0.1:3774")
          : defaultAdapter;

    try {
      const [harnesses, projects, threadList] = await Promise.all([
        nextAdapter.listHarnesses(),
        nextAdapter.listProjects(),
        nextAdapter.listThreads(),
      ]);

      if (unsubscribeAdapter) unsubscribeAdapter();
      unsubscribeAdapter = nextAdapter.subscribe((event) => {
        get().applyEvent(event);
      });

      const threads: Record<string, Thread> = {};
      const threadOrder: string[] = [];
      for (const t of threadList) {
        threads[t.id] = withValidModel(t, harnesses);
        threadOrder.push(t.id);
      }
      const firstId = threadOrder[0] ?? null;
      const firstMessages = firstId
        ? await nextAdapter.getThreadMessages(firstId).catch(() => [])
        : [];

      set({
        adapter: nextAdapter,
        initialized: true,
        harnesses,
        projects,
        threads,
        threadOrder,
        activeThreadId: firstId,
        openTabIds: threadOrder.slice(0, 2),
        messagesByThread: firstId ? { [firstId]: firstMessages } : {},
        selectedFilePath: firstId ? threads[firstId]?.changedFiles[0]?.path ?? null : null,
        openInspectorFiles: firstId
          ? threads[firstId]?.changedFiles.map((f) => f.path) ?? []
          : [],
      });

      // Ensure a project-less Quick Chat is ready immediately on a clean workspace so the Composer is always usable
      if (!firstId) {
        await get().createThread(projects[0]?.id ?? "");
      }

      if (!silent) {
        get().showToast(
          mode === "t3"
            ? `Connected to T3 Live Server (${baseUrl ?? "localhost:3773"})`
            : mode === "daemon"
              ? `Connected to ZetaDaemon (${baseUrl ?? "localhost:3774"})`
              : "Switched to MockAdapter (Demo)",
        );
      }
      return true;
    } catch (err) {
      if (!silent) {
        get().showToast(
          `Could not connect to backend: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return false;
    }
  },

  setActiveView: (activeView) => set({ activeView, mobileSidebarOpen: false }),
  openSettings: (section) =>
    set((s) => ({
      activeView: "settings",
      settingsSection: section ?? s.settingsSection,
      mobileSidebarOpen: false,
    })),

  selectThread: async (threadId) => {
    const state = get();
    set((s) => {
      const target = s.threads[threadId];
      // Clear unseen "completed" highlight when switching into a finished thread from another tab
      const shouldMarkRead =
        Boolean(target) &&
        target.status === "completed" &&
        s.activeThreadId !== threadId;
      return {
        activeThreadId: threadId,
        activeView: "chat",
        mobileSidebarOpen: false,
        threads: shouldMarkRead && target
          ? {
              ...s.threads,
              [threadId]: { ...target, status: "idle" },
            }
          : s.threads,
        openTabIds: s.openTabIds.includes(threadId)
          ? s.openTabIds
          : [...s.openTabIds, threadId],
        selectedFilePath: target?.changedFiles[0]?.path ?? null,
        openInspectorFiles: target?.changedFiles.map((f) => f.path) ?? [],
      };
    });
    if (!state.messagesByThread[threadId]) {
      const msgs = await state.adapter.getThreadMessages(threadId);
      set((s) => ({
        messagesByThread: { ...s.messagesByThread, [threadId]: msgs },
      }));
    }
  },

  closeTab: (threadId) => {
    set((s) => {
      const idx = s.openTabIds.indexOf(threadId);
      if (idx === -1) return s;
      const nextTabs = s.openTabIds.filter((id) => id !== threadId);
      let nextActive = s.activeThreadId;
      if (s.activeThreadId === threadId) {
        nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
      }
      return {
        openTabIds: nextTabs,
        activeThreadId: nextActive,
        selectedFilePath: nextActive
          ? s.threads[nextActive]?.changedFiles[0]?.path ?? null
          : null,
      };
    });
  },

  closeOtherTabs: (threadId) => {
    set((s) => ({
      openTabIds: s.openTabIds.includes(threadId) ? [threadId] : s.openTabIds,
      activeThreadId: threadId,
      activeView: "chat",
    }));
  },

  closeTabsToRight: (threadId) => {
    set((s) => {
      const idx = s.openTabIds.indexOf(threadId);
      if (idx === -1) return s;
      const nextTabs = s.openTabIds.slice(0, idx + 1);
      const nextActive =
        s.activeThreadId && nextTabs.includes(s.activeThreadId)
          ? s.activeThreadId
          : threadId;
      return {
        openTabIds: nextTabs,
        activeThreadId: nextActive,
      };
    });
  },

  refreshHarnesses: async () => {
    const harnesses = await get().adapter.listHarnesses().catch(() => null);
    if (harnesses) set({ harnesses });
  },

  createThread: async (projectId) => {
    const state = get();
    // Allow project-less quick chats (projectId = "") when no project is open or explicitly requested
    const targetProject =
      projectId !== undefined ? projectId : (state.projects[0]?.id ?? "");

    // Reuse an existing empty "New thread" in the target project instead of spawning duplicates
    const existingEmptyId = state.threadOrder.find((id) => {
      const t = state.threads[id];
      const msgs = state.messagesByThread[id];
      return t && t.projectId === targetProject && (!msgs || msgs.length === 0);
    });

    if (existingEmptyId) {
      set((s) => ({
        activeThreadId: existingEmptyId,
        activeView: "chat",
        mobileSidebarOpen: false,
        openTabIds: s.openTabIds.includes(existingEmptyId)
          ? s.openTabIds
          : [...s.openTabIds, existingEmptyId],
        selectedFilePath: null,
      }));
      return;
    }

    const defaultHarness = state.harnesses[0];
    const useWorktrees = useSettingsStore.getState().defaultWorktrees;
    const projectObj = state.projects.find((p) => p.id === targetProject);

    const created = await state.adapter.createThread({
      projectId: targetProject,
      provider: defaultHarness?.id ?? "claude-code",
      model: defaultHarness?.defaultModel ?? "default",
      useWorktree: useWorktrees,
    });

    // If running in Tauri with isolated Git worktrees enabled on a real local repo, create a real worktree
    if (useWorktrees && projectObj?.hasWorktrees && projectObj.path && !projectObj.path.startsWith("~")) {
      const branchSlug = `zeta/${created.id.slice(-6)}`;
      void createLocalGitWorktree(projectObj.path, branchSlug)
        .then((wt) => {
          if (!wt) return;
          set((s) => {
            const cur = s.threads[created.id];
            if (!cur) return s;
            return {
              threads: {
                ...s.threads,
                [created.id]: { ...cur, branch: wt.branch, worktreePath: wt.path },
              },
            };
          });
        })
        .catch(() => {
          // Non-fatal: thread falls back to project main working tree
        });
    }

    set((s) => ({
      threads: { ...s.threads, [created.id]: created },
      threadOrder: [created.id, ...s.threadOrder],
      openTabIds: [...s.openTabIds, created.id],
      messagesByThread: { ...s.messagesByThread, [created.id]: [] },
      activeThreadId: created.id,
      activeView: "chat",
      mobileSidebarOpen: false,
      selectedFilePath: null,
    }));
  },

  renameThread: (threadId, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return {
        threads: { ...s.threads, [threadId]: { ...t, title: trimmed } },
      };
    });
  },

  togglePinThread: (threadId) => {
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return {
        threads: { ...s.threads, [threadId]: { ...t, pinned: !t.pinned } },
      };
    });
  },

  toggleArchiveThread: (threadId) => {
    const state = get();
    const t = state.threads[threadId];
    if (!t) return;
    const nextArchived = !t.archived;
    set((s) => {
      const thread = s.threads[threadId];
      if (!thread) return s;
      const nextTabs = nextArchived
        ? s.openTabIds.filter((id) => id !== threadId)
        : s.openTabIds;
      const nextActive =
        nextArchived && s.activeThreadId === threadId
          ? (nextTabs[nextTabs.length - 1] ??
            s.threadOrder.find((id) => id !== threadId && !s.threads[id]?.archived) ??
            null)
          : s.activeThreadId;
      return {
        threads: {
          ...s.threads,
          [threadId]: {
            ...thread,
            archived: nextArchived,
            pinned: nextArchived ? false : thread.pinned,
          },
        },
        openTabIds: nextTabs,
        activeThreadId: nextActive,
      };
    });
    state.showToast(nextArchived ? `Archived "${t.title}"` : `Restored "${t.title}"`);
  },

  forkThread: async (threadId) => {
    const state = get();
    const source = state.threads[threadId];
    if (!source) return;
    const created = await state.adapter.createThread({
      projectId: source.projectId,
      title: `${source.title} (fork)`,
      provider: source.activeProvider,
      model: source.activeModel,
      useWorktree: Boolean(source.worktreePath),
    });
    const sourceMsgs = state.messagesByThread[threadId] ?? [];
    set((s) => ({
      threads: { ...s.threads, [created.id]: created },
      threadOrder: [created.id, ...s.threadOrder],
      openTabIds: [...s.openTabIds, created.id],
      messagesByThread: {
        ...s.messagesByThread,
        [created.id]: sourceMsgs.map((m) => ({ ...m, threadId: created.id })),
      },
      activeThreadId: created.id,
      activeView: "chat",
    }));
    state.showToast(`Forked "${source.title}"`);
  },

  deleteThread: (threadId) => {
    set((s) => {
      const nextThreads = { ...s.threads };
      delete nextThreads[threadId];
      const nextOrder = s.threadOrder.filter((id) => id !== threadId);
      const nextTabs = s.openTabIds.filter((id) => id !== threadId);
      const nextMsgs = { ...s.messagesByThread };
      delete nextMsgs[threadId];
      const nextActive =
        s.activeThreadId === threadId
          ? (nextTabs[nextTabs.length - 1] ?? nextOrder[0] ?? null)
          : s.activeThreadId;
      return {
        threads: nextThreads,
        threadOrder: nextOrder,
        openTabIds: nextTabs,
        messagesByThread: nextMsgs,
        activeThreadId: nextActive,
      };
    });
  },

  addProject: async (input, openNewThread = true) => {
    const state = get();
    const project = await state.adapter.addProject(input);
    set((s) => {
      const exists = s.projects.some((p) => p.id === project.id);
      return {
        projects: exists ? s.projects : [project, ...s.projects],
      };
    });
    if (openNewThread) {
      await get().createThread(project.id);
    }
    return project;
  },

  renameProject: (projectId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, name: trimmed } : p,
      ),
    }));
  },

  updateProjectAppearance: (projectId, icon, color) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, icon, color } : p,
      ),
    }));
  },

  removeProject: (projectId) => {
    set((s) => {
      const nextProjects = s.projects.filter((p) => p.id !== projectId);
      const removedThreadIds = new Set(
        s.threadOrder.filter((id) => s.threads[id]?.projectId === projectId),
      );
      const nextOrder = s.threadOrder.filter((id) => !removedThreadIds.has(id));
      const nextTabs = s.openTabIds.filter((id) => !removedThreadIds.has(id));
      const nextThreads = { ...s.threads };
      const nextMsgs = { ...s.messagesByThread };
      removedThreadIds.forEach((id) => {
        delete nextThreads[id];
        delete nextMsgs[id];
      });
      const nextActive =
        s.activeThreadId && removedThreadIds.has(s.activeThreadId)
          ? (nextTabs[nextTabs.length - 1] ?? nextOrder[0] ?? null)
          : s.activeThreadId;
      return {
        projects: nextProjects,
        threads: nextThreads,
        threadOrder: nextOrder,
        openTabIds: nextTabs,
        messagesByThread: nextMsgs,
        activeThreadId: nextActive,
      };
    });
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
  toggleDesktopSidebar: () =>
    set((s) => ({ desktopSidebarCollapsed: !s.desktopSidebarCollapsed })),
  setSidebarWidth: (width) =>
    set({ sidebarWidth: Math.min(420, Math.max(200, width)) }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  toggleInspector: () =>
    set((s) => ({
      inspectorOpen: !s.inspectorOpen,
      inspectorExpanded: s.inspectorOpen ? false : s.inspectorExpanded,
    })),
  toggleInspectorExpanded: () =>
    set((s) => ({
      inspectorOpen: true,
      inspectorExpanded: !s.inspectorExpanded,
    })),
  setInspectorWidth: (width) =>
    set({ inspectorWidth: Math.min(820, Math.max(300, width)) }),

  openFileInInspector: (filePath) =>
    set((s) => ({
      selectedFilePath: filePath,
      openInspectorFiles: s.openInspectorFiles.includes(filePath)
        ? s.openInspectorFiles
        : [...s.openInspectorFiles, filePath],
      openInspectorTabs: s.openInspectorTabs.includes("files")
        ? s.openInspectorTabs
        : [...s.openInspectorTabs, "files"],
      inspectorTab: "files",
      inspectorOpen: true,
      inspectorPulseSeq: s.inspectorPulseSeq + 1,
    })),

  closeInspectorFile: (filePath) =>
    set((s) => {
      const idx = s.openInspectorFiles.indexOf(filePath);
      if (idx === -1) return s;
      const nextFiles = s.openInspectorFiles.filter((p) => p !== filePath);
      const nextSelected =
        s.selectedFilePath === filePath
          ? (nextFiles[Math.min(idx, nextFiles.length - 1)] ?? null)
          : s.selectedFilePath;
      return {
        openInspectorFiles: nextFiles,
        selectedFilePath: nextSelected,
        inspectorTab:
          s.inspectorTab === "diff" && !nextSelected ? "launcher" : s.inspectorTab,
      };
    }),

  setInspectorTab: (inspectorTab) =>
    set((s) => {
      if (inspectorTab === "launcher" || inspectorTab === "diff") {
        return { inspectorTab };
      }
      const openInspectorTabs = s.openInspectorTabs.includes(inspectorTab)
        ? s.openInspectorTabs
        : [...s.openInspectorTabs, inspectorTab];
      return {
        inspectorTab,
        openInspectorTabs,
      };
    }),

  closeInspectorTab: (tab) =>
    set((s) => {
      const idx = s.openInspectorTabs.indexOf(tab);
      if (idx === -1) return s;
      const nextTabs = s.openInspectorTabs.filter((t) => t !== tab);
      let nextActive: InspectorTab = s.inspectorTab;
      if (s.inspectorTab === tab) {
        if (nextTabs.length > 0) {
          nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]!;
        } else if (s.openInspectorFiles.length > 0 && s.selectedFilePath) {
          nextActive = "diff";
        } else {
          nextActive = "launcher";
        }
      }
      return {
        openInspectorTabs: nextTabs,
        inspectorTab: nextActive,
      };
    }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setAddProjectModalOpen: (addProjectModalOpen) => set({ addProjectModalOpen }),

  showToast: (msg) => {
    if (toastTimer) window.clearTimeout(toastTimer);
    set({ toastMessage: msg });
    toastTimer = window.setTimeout(() => {
      set({ toastMessage: null });
    }, 2800);
  },

  appendToComposerDraft: (text) =>
    set((s) => ({
      activeView: "chat",
      pendingDraftAppend: {
        seq: (s.pendingDraftAppend?.seq ?? 0) + 1,
        text,
      },
    })),

  clearPendingDraftAppend: () => set({ pendingDraftAppend: null }),

  addComposerSnippet: (snippet) =>
    set((s) => ({
      activeView: "chat",
      composerSnippets: [
        ...s.composerSnippets,
        { ...snippet, id: `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
      ],
    })),

  removeComposerSnippet: (id) =>
    set((s) => ({
      composerSnippets: s.composerSnippets.filter((sn) => sn.id !== id),
    })),

  clearComposerSnippets: () => set({ composerSnippets: [] }),

  sendMessage: async (content) => {
    const trimmed = content.trim();
    if (!trimmed) return;

    let state = get();
    let threadId = state.activeThreadId;
    // Auto-create a project-less quick chat if user sends a message with no active thread
    if (!threadId || !state.threads[threadId]) {
      await get().createThread(state.projects[0]?.id ?? "");
      state = get();
      threadId = state.activeThreadId;
    }
    if (!threadId) return;
    const thread = state.threads[threadId];
    if (!thread) return;

    // Deferred cross-provider handoff: only generate & emit a compact/delta handoff
    // when the user actually sends a prompt to a different provider than the last
    // assistant turn (never on idle model/provider browsing or on an empty new chat).
    const existingMsgs = state.messagesByThread[threadId] ?? [];
    const lastAssistant = [...existingMsgs]
      .reverse()
      .find((m) => m.role === "assistant" && m.provider);

    if (lastAssistant?.provider && lastAssistant.provider !== thread.activeProvider) {
      const handoff = buildCompactHandoff(thread, existingMsgs, thread.activeProvider);
      set((s) => ({
        threads: {
          ...s.threads,
          [threadId]: {
            ...s.threads[threadId],
            compactState: handoff.state,
          },
        },
      }));
      await state.adapter.switchProvider(
        threadId,
        thread.activeProvider,
        thread.activeModel,
      );
    }

    const nextTitle =
      thread.title === "New thread" ? trimmed.slice(0, 48) : thread.title;

    set((s) => ({
      threads: {
        ...s.threads,
        [threadId]: {
          ...s.threads[threadId],
          title: nextTitle,
          status: "working",
          updatedAt: "Just now",
        },
      },
    }));

    const project = state.projects.find((p) => p.id === thread.projectId);
    const repoPath = thread.worktreePath ?? project?.path;
    const gitCheckpointHash =
      isTauriRuntime() && repoPath
        ? await createGitCheckpointNative(
            repoPath,
            `zetacode:${threadId.slice(0, 8)}:${trimmed.slice(0, 32)}`,
          ).catch(() => null)
        : null;

    const { userMessage, assistantMessage } = await state.adapter.sendMessage({
      threadId,
      content: trimmed,
      provider: thread.activeProvider,
      model: thread.activeModel,
      reasoningLevel: thread.reasoningLevel,
      accessMode: thread.accessMode,
      planMode: thread.planMode,
    });

    const enrichedUserMessage: Message = gitCheckpointHash
      ? { ...userMessage, gitCheckpointHash }
      : userMessage;

    set((s) => ({
      messagesByThread: {
        ...s.messagesByThread,
        [threadId]: [
          ...(s.messagesByThread[threadId] ?? []),
          enrichedUserMessage,
          assistantMessage,
        ],
      },
    }));
  },

  restoreGitCheckpoint: async (threadId, hash) => {
    const state = get();
    const thread = state.threads[threadId];
    if (!thread) return;
    const project = state.projects.find((p) => p.id === thread.projectId);
    const repoPath = thread.worktreePath ?? project?.path;
    if (!repoPath || !isTauriRuntime()) {
      state.showToast(tx("Git checkpoint restore requires the desktop app"));
      return;
    }
    try {
      const msg = await restoreGitCheckpointNative(repoPath, hash);
      state.showToast(msg ?? `Restored checkpoint ${hash.slice(0, 7)}`);
      await state.syncThreadGitDiffs(threadId);
    } catch (err) {
      state.showToast(
        `Checkpoint restore failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  },

  compactThreadContext: async (threadId) => {
    const state = get();
    const thread = state.threads[threadId];
    if (!thread) return;
    const existingMsgs = state.messagesByThread[threadId] ?? [];
    const handoff = buildCompactHandoff(thread, existingMsgs, thread.activeProvider);

    // Clear the live provider session reference so the next turn starts with a clean
    // ~1.5k–3k token compact state instead of replaying a bloated 100k+ token context.
    const nextSessions = { ...thread.providerSessions };
    delete nextSessions[thread.activeProvider];

    set((s) => {
      const cur = s.threads[threadId];
      if (!cur) return s;
      return {
        threads: {
          ...s.threads,
          [threadId]: {
            ...cur,
            compactState: handoff.state,
            providerSessions: nextSessions,
            contextUsage: {
              ...cur.contextUsage,
              usedTokens: handoff.state.estimatedTokens,
              cachedTokens: 0,
            },
            updatedAt: "Just now",
          },
        },
      };
    });

    await state.adapter
      .switchProvider(threadId, thread.activeProvider, thread.activeModel)
      .catch(() => {});

    state.showToast(
      `Compacted thread context (~${handoff.state.estimatedTokens.toLocaleString()} tokens)`,
    );
  },

  fetchProviderCommands: async (providerId, projectPath) => {
    const adapter = get().adapter;
    if (!adapter.listCommands) return;
    try {
      const commands = await adapter.listCommands(providerId, projectPath);
      set((s) => ({
        providerCommands: {
          ...s.providerCommands,
          [providerId]: commands,
        },
      }));
    } catch {
      // keep previous cached commands if daemon is temporarily unreachable
    }
  },

  interruptActiveThread: async () => {
    const { activeThreadId, adapter } = get();
    if (!activeThreadId) return;
    await adapter.interruptThread(activeThreadId);
  },

  rollbackAndEditMessage: async (threadId, messageId, newContent) => {
    const state = get();
    const trimmed = newContent.trim();
    if (!trimmed) return;

    // Stop any active run first
    await state.adapter.interruptThread(threadId);

    const msgs = state.messagesByThread[threadId] ?? [];
    const targetIdx = msgs.findIndex((m) => m.id === messageId);
    if (targetIdx === -1) return;

    // Roll back messages strictly before this checkpoint and rebuild changedFiles up to that point
    const keptMessages = msgs.slice(0, targetIdx);
    const keptFiles = keptMessages
      .flatMap((m) => m.blocks)
      .filter((b): b is Extract<typeof b, { type: "file_change" }> => b.type === "file_change")
      .map((b) => b.file);

    const rolledBackCount = msgs.length - targetIdx;

    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return {
        messagesByThread: {
          ...s.messagesByThread,
          [threadId]: keptMessages,
        },
        threads: {
          ...s.threads,
          [threadId]: {
            ...t,
            status: "idle",
            changedFiles: keptFiles,
          },
        },
        openInspectorFiles: keptFiles.map((f) => f.path),
        selectedFilePath: keptFiles[0]?.path ?? null,
      };
    });

    state.showToast(
      `Rolled back ${rolledBackCount} ${rolledBackCount === 1 ? "message" : "messages"} to checkpoint`,
    );

    // Re-send edited prompt from the clean checkpoint
    await get().sendMessage(trimmed);
  },

  enqueuePrompt: (threadId, content) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const item: QueuedPrompt = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      createdAt: "Queued",
    };
    set((s) => ({
      queuedPromptsByThread: {
        ...s.queuedPromptsByThread,
        [threadId]: [...(s.queuedPromptsByThread[threadId] ?? []), item],
      },
    }));
    get().showToast(tx("Queued — will send automatically when turn finishes"));
  },

  removeQueuedPrompt: (threadId, queueId) => {
    set((s) => ({
      queuedPromptsByThread: {
        ...s.queuedPromptsByThread,
        [threadId]: (s.queuedPromptsByThread[threadId] ?? []).filter(
          (q) => q.id !== queueId,
        ),
      },
    }));
  },

  sendQueuedPromptNow: async (threadId, queueId) => {
    const state = get();
    const list = state.queuedPromptsByThread[threadId] ?? [];
    const target = list.find((q) => q.id === queueId);
    if (!target) return;

    state.removeQueuedPrompt(threadId, queueId);
    if (state.threads[threadId]?.status === "working") {
      await state.adapter.interruptThread(threadId);
    }
    if (state.activeThreadId !== threadId) {
      await state.selectThread(threadId);
    }
    await get().sendMessage(target.text);
  },

  forkThreadFromMessage: async (threadId, messageId) => {
    const state = get();
    const source = state.threads[threadId];
    if (!source) return;
    const sourceMsgs = state.messagesByThread[threadId] ?? [];
    const idx = sourceMsgs.findIndex((m) => m.id === messageId);
    const sliced = idx >= 0 ? sourceMsgs.slice(0, idx + 1) : sourceMsgs;

    const created = await state.adapter.createThread({
      projectId: source.projectId,
      title: `${source.title} (branch)`,
      provider: source.activeProvider,
      model: source.activeModel,
      useWorktree: Boolean(source.worktreePath),
    });

    set((s) => ({
      threads: { ...s.threads, [created.id]: created },
      threadOrder: [created.id, ...s.threadOrder],
      openTabIds: [...s.openTabIds, created.id],
      messagesByThread: {
        ...s.messagesByThread,
        [created.id]: sliced.map((m) => ({ ...m, threadId: created.id })),
      },
      activeThreadId: created.id,
      activeView: "chat",
    }));
    state.showToast(`Forked branch from checkpoint`);
  },

  regenerateMessage: async (threadId, assistantMessageId) => {
    const state = get();
    const msgs = state.messagesByThread[threadId] ?? [];
    const idx = msgs.findIndex((m) => m.id === assistantMessageId);
    if (idx < 0) return;

    // Find the nearest preceding user message to re-run
    let userMsgIndex = -1;
    for (let i = idx - 1; i >= 0; i--) {
      if (msgs[i]?.role === "user") {
        userMsgIndex = i;
        break;
      }
    }
    if (userMsgIndex < 0) return;
    const userMsg = msgs[userMsgIndex];
    const prompt = userMsg.blocks
      .filter((b) => b.type === "text")
      .map((b) => b.content)
      .join("\n")
      .trim();
    if (!prompt) return;

    await get().rollbackAndEditMessage(threadId, userMsg.id, prompt);
  },

  openSnippetInInspector: (title, lang, code) => {
    const state = get();
    const threadId = state.activeThreadId;
    if (!threadId) return;
    const ext = lang || "txt";
    const virtualPath = `snippets/${title.replace(/[^a-zA-Z0-9_-]/g, "_")}.${ext}`;
    const lines = code.split("\n");
    const unifiedDiff = [
      `@@ -0,0 +1,${lines.length} @@ ${virtualPath}`,
      ...lines.map((l) => `+${l}`),
    ].join("\n");

    set((s) => {
      const thread = s.threads[threadId];
      if (!thread) return s;
      const exists = thread.changedFiles.some((f) => f.path === virtualPath);
      const nextChanges = exists
        ? thread.changedFiles.map((f) =>
            f.path === virtualPath
              ? { ...f, additions: lines.length, deletions: 0, diff: unifiedDiff }
              : f,
          )
        : [
            ...thread.changedFiles,
            {
              id: `snippet-${virtualPath}`,
              path: virtualPath,
              kind: "created" as const,
              additions: lines.length,
              deletions: 0,
              diff: unifiedDiff,
            },
          ];
      return {
        threads: {
          ...s.threads,
          [threadId]: { ...thread, changedFiles: nextChanges },
        },
        selectedFilePath: virtualPath,
        openInspectorFiles: s.openInspectorFiles.includes(virtualPath)
          ? s.openInspectorFiles
          : [...s.openInspectorFiles, virtualPath],
        inspectorTab: "diff",
        inspectorOpen: true,
        inspectorPulseSeq: s.inspectorPulseSeq + 1,
      };
    });
  },

  resumeWithProviderAfterLimit: async (threadId, blockId, toProvider) => {
    const state = get();
    const harness = state.harnesses.find((h) => h.id === toProvider);
    if (!harness) return;

    // Mark rate limit card as resolved
    set((s) => {
      const msgs = s.messagesByThread[threadId] ?? [];
      return {
        messagesByThread: {
          ...s.messagesByThread,
          [threadId]: msgs.map((m) => ({
            ...m,
            blocks: m.blocks.map((b) =>
              b.id === blockId && b.type === "rate_limit"
                ? { ...b, resolved: true, resumedWith: toProvider }
                : b,
            ),
          })),
        },
      };
    });

    await get().switchThreadProvider(threadId, toProvider);
    state.showToast(`Resuming seamlessly with ${harness.displayName}`);
    await get().sendMessage("Continue from the compact context checkpoint and finish the task.");
  },

  respondToApproval: async (threadId, requestId, optionId) => {
    set((s) => {
      const msgs = s.messagesByThread[threadId] ?? [];
      const updatedMsgs = msgs.map((m) => ({
        ...m,
        blocks: m.blocks.map((b) =>
          b.type === "approval" && b.approval.requestId === requestId
            ? {
                ...b,
                approval: {
                  ...b.approval,
                  status: "resolved" as const,
                  selectedOptionId: optionId,
                },
              }
            : b,
        ),
      }));
      const thread = s.threads[threadId];
      return {
        messagesByThread: { ...s.messagesByThread, [threadId]: updatedMsgs },
        threads: thread
          ? {
              ...s.threads,
              [threadId]: { ...thread, status: "working", updatedAt: "Just now" },
            }
          : s.threads,
      };
    });

    await get().adapter.respondToApproval(threadId, requestId, optionId);
  },

  switchThreadProvider: async (threadId, providerId) => {
    const state = get();
    const thread = state.threads[threadId];
    const harness = state.harnesses.find((h) => h.id === providerId);
    if (!thread || !harness || thread.activeProvider === providerId) return;

    const toModel = harness.defaultModel;

    // Only update the pending provider/model selection in UI state.
    // The actual compact/delta handoff is deferred until `sendMessage` runs,
    // so browsing providers never spams handoff pills or wastes context tokens.
    set((s) => ({
      threads: {
        ...s.threads,
        [threadId]: {
          ...s.threads[threadId],
          activeProvider: providerId,
          activeModel: toModel,
          reasoningLevel: harness.reasoningLevels.includes(thread.reasoningLevel)
            ? thread.reasoningLevel
            : harness.reasoningLevels[0] ?? "medium",
          accessMode: harness.accessModes.includes(thread.accessMode)
            ? thread.accessMode
            : harness.accessModes[0] ?? "supervised",
          planMode: harness.supportsPlan ? thread.planMode : false,
        },
      },
    }));
  },

  syncThreadGitDiffs: async (threadId) => {
    const state = get();
    const thread = state.threads[threadId];
    if (!thread) return 0;
    const project = state.projects.find((p) => p.id === thread.projectId);
    const repoPath = thread.worktreePath ?? project?.path;
    if (!repoPath) return 0;

    try {
      const diffs = await getLocalGitDiffs(repoPath);
      if (diffs.length === 0) {
        state.showToast(tx("Working tree is clean (no uncommitted Git diffs)"));
        return 0;
      }
      set((s) => {
        const cur = s.threads[threadId];
        if (!cur) return s;
        return {
          threads: {
            ...s.threads,
            [threadId]: { ...cur, changedFiles: diffs },
          },
          openInspectorFiles: diffs.slice(0, 4).map((d) => d.path),
          openInspectorTabs: s.openInspectorTabs.includes("files")
            ? s.openInspectorTabs
            : [...s.openInspectorTabs, "files"],
          selectedFilePath: diffs[0]?.path ?? s.selectedFilePath,
          inspectorTab: "files",
          inspectorOpen: true,
        };
      });
      state.showToast(`Synced ${diffs.length} live Git diffs from ${project?.name ?? "repo"}`);
      return diffs.length;
    } catch (err) {
      state.showToast(`Git diff sync failed: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  },

  setThreadAccount: (threadId, accountId) =>
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return { threads: { ...s.threads, [threadId]: { ...t, activeAccountId: accountId } } };
    }),

  setThreadModel: (threadId, modelId) =>
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return { threads: { ...s.threads, [threadId]: { ...t, activeModel: modelId } } };
    }),

  setThreadReasoning: (threadId, level) =>
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return { threads: { ...s.threads, [threadId]: { ...t, reasoningLevel: level } } };
    }),

  setThreadAccessMode: (threadId, mode) =>
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return { threads: { ...s.threads, [threadId]: { ...t, accessMode: mode } } };
    }),

  toggleThreadPlanMode: (threadId) =>
    set((s) => {
      const t = s.threads[threadId];
      if (!t) return s;
      return { threads: { ...s.threads, [threadId]: { ...t, planMode: !t.planMode } } };
    }),

  applyEvent: (event) => {
    const flushPendingDeltas = () => {
      if (deltaFlushRafId !== null) {
        window.cancelAnimationFrame(deltaFlushRafId);
        deltaFlushRafId = null;
      }
      if (pendingDeltas.size === 0) return;
      const batch = Array.from(pendingDeltas.values());
      pendingDeltas.clear();

      set((s) => {
        let nextMessagesByThread: Record<string, Message[]> | null = null;
        for (const item of batch) {
          if (!s.threads[item.threadId]) continue;
          const currentMap = nextMessagesByThread ?? s.messagesByThread;
          const msgs = currentMap[item.threadId] ?? [];
          const updated = applyDeltaToMessages(
            msgs,
            item.messageId,
            item.blockId,
            item.type === "text_delta" ? "text" : "reasoning",
            item.delta,
          );
          if (updated !== msgs) {
            if (!nextMessagesByThread) {
              nextMessagesByThread = { ...s.messagesByThread };
            }
            nextMessagesByThread[item.threadId] = updated;
          }
        }
        return nextMessagesByThread ? { messagesByThread: nextMessagesByThread } : s;
      });
    };

    // Coalesce high-frequency streaming deltas to at most 1 Zustand commit per animation frame (~60fps)
    if (event.type === "text_delta" || event.type === "reasoning_delta") {
      const key = `${event.type}:${event.threadId}:${event.messageId}:${event.blockId}`;
      const existing = pendingDeltas.get(key);
      if (existing) {
        existing.delta += event.delta;
      } else {
        pendingDeltas.set(key, {
          type: event.type,
          threadId: event.threadId,
          messageId: event.messageId,
          blockId: event.blockId,
          delta: event.delta,
        });
      }
      if (deltaFlushRafId === null) {
        deltaFlushRafId = window.requestAnimationFrame(() => {
          deltaFlushRafId = null;
          flushPendingDeltas();
        });
      }
      return;
    }

    // Flush any buffered deltas synchronously before structural events to preserve exact ordering
    flushPendingDeltas();

    set((s) => {
      const thread = s.threads[event.threadId];
      if (!thread) return s;
      const msgs = s.messagesByThread[event.threadId] ?? [];

      switch (event.type) {

        case "tool_call": {
          const updated = msgs.map((m) => {
            if (m.id !== event.messageId) return m;
            return {
              ...m,
              blocks: [
                ...m.blocks,
                {
                  id: `tool-${event.callId}`,
                  type: "tool" as const,
                  callId: event.callId,
                  name: event.name,
                  summary: event.summary,
                  status: event.status,
                  parentCallId: event.parentCallId,
                  subagent: event.subagent,
                  startedAt: Date.now(),
                },
              ],
            };
          });
          return { messagesByThread: { ...s.messagesByThread, [event.threadId]: updated } };
        }

        case "tool_result": {
          const updated = msgs.map((m) => {
            if (m.id !== event.messageId) return m;
            return {
              ...m,
              blocks: m.blocks.map((b) =>
                b.type === "tool" && b.callId === event.callId
                  ? {
                      ...b,
                      status: event.exitCode === 0 ? ("success" as const) : ("error" as const),
                      exitCode: event.exitCode,
                      output: event.output,
                    }
                  : b,
              ),
            };
          });
          return { messagesByThread: { ...s.messagesByThread, [event.threadId]: updated } };
        }

        case "file_changed": {
          const updated = msgs.map((m) => {
            if (m.id !== event.messageId) return m;
            return {
              ...m,
              blocks: [
                ...m.blocks,
                { id: `file-${event.file.id}`, type: "file_change" as const, file: event.file },
              ],
            };
          });
          const existingIdx = thread.changedFiles.findIndex((f) => f.path === event.file.path);
          const nextFiles =
            existingIdx >= 0
              ? thread.changedFiles.map((f, i) => (i === existingIdx ? event.file : f))
              : [event.file, ...thread.changedFiles];

          return {
            messagesByThread: { ...s.messagesByThread, [event.threadId]: updated },
            threads: {
              ...s.threads,
              [event.threadId]: {
                ...thread,
                changedFiles: nextFiles,
                compactState: {
                  ...thread.compactState,
                  touchedFiles: Array.from(
                    new Set([event.file.path, ...thread.compactState.touchedFiles]),
                  ),
                  updatedAt: "Just now",
                },
              },
            },
            selectedFilePath: s.selectedFilePath ?? event.file.path,
          };
        }

        case "approval_requested": {
          maybeNotifyOs(
            "ZetaCode — Approval required",
            `${thread.title}: ${event.approval.title}`,
          );
          const updated = msgs.map((m) => {
            if (m.id !== event.messageId) return m;
            return {
              ...m,
              blocks: [
                ...m.blocks,
                {
                  id: `app-${event.approval.requestId}`,
                  type: "approval" as const,
                  approval: event.approval,
                },
              ],
            };
          });
          return {
            messagesByThread: { ...s.messagesByThread, [event.threadId]: updated },
            threads: {
              ...s.threads,
              [event.threadId]: { ...thread, status: "awaiting_input", updatedAt: "Just now" },
            },
          };
        }

        case "context_usage": {
          return {
            threads: {
              ...s.threads,
              [event.threadId]: {
                ...thread,
                contextUsage: {
                  usedTokens: event.usedTokens,
                  maxTokens: event.maxTokens,
                  cachedTokens: event.cachedTokens,
                },
              },
            },
          };
        }

        case "handoff_completed": {
          playSignalCue("handoff");
          const handoffMsg: Message = {
            id: `handoff-${event.seq}`,
            threadId: event.threadId,
            role: "system",
            createdAt: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
            blocks: [
              {
                id: `blk-h-${event.seq}`,
                type: "handoff",
                fromProvider: event.fromProvider,
                toProvider: event.toProvider,
                mode: event.mode,
                tokensSent: event.tokensSent,
              },
            ],
          };
          return {
            messagesByThread: {
              ...s.messagesByThread,
              [event.threadId]: [...msgs, handoffMsg],
            },
            threads: {
              ...s.threads,
              [event.threadId]: {
                ...thread,
                compactState: event.compactState,
                providerSessions: {
                  ...thread.providerSessions,
                  [event.toProvider]: {
                    provider: event.toProvider,
                    sessionId:
                      thread.providerSessions[event.toProvider]?.sessionId ??
                      `ses_${event.toProvider}_${event.seq}`,
                    lastSeq: event.seq,
                    updatedAt: "Just now",
                  },
                },
              },
            },
          };
        }

        case "rate_limited": {
          playSignalCue("ask");
          const updated = msgs.map((m) => {
            if (m.id !== event.messageId) return m;
            return {
              ...m,
              blocks: [
                ...m.blocks,
                {
                  id: `rl-${event.seq}`,
                  type: "rate_limit" as const,
                  provider: event.provider,
                  model: event.model,
                  resetLabel: event.resetLabel,
                },
              ],
            };
          });
          return {
            messagesByThread: { ...s.messagesByThread, [event.threadId]: updated },
            threads: {
              ...s.threads,
              [event.threadId]: { ...thread, status: "rate_limited", updatedAt: "Just now" },
            },
          };
        }

        case "commands_discovered": {
          return {
            providerCommands: {
              ...s.providerCommands,
              [event.provider]: event.commands,
            },
          };
        }

        case "turn_completed": {
          const nextStatus =
            event.status === "error"
              ? "error"
              : event.status === "interrupted"
                ? "idle"
                : "completed";
          if (nextStatus === "completed") {
            playSignalCue("completed");
            maybeNotifyOs(
              "ZetaCode — Turn completed",
              `${thread.title} finished running.`,
            );
          }
          const queued = s.queuedPromptsByThread[event.threadId] ?? [];
          if (nextStatus === "completed" && queued.length > 0) {
            const [nextPrompt, ...rest] = queued;
            window.setTimeout(() => {
              const current = get();
              if (current.activeThreadId === event.threadId) {
                void current.sendMessage(nextPrompt.text);
              }
            }, 180);
            return {
              queuedPromptsByThread: {
                ...s.queuedPromptsByThread,
                [event.threadId]: rest,
              },
              threads: {
                ...s.threads,
                [event.threadId]: { ...thread, status: nextStatus, updatedAt: "Just now" },
              },
            };
          }
          return {
            threads: {
              ...s.threads,
              [event.threadId]: { ...thread, status: nextStatus, updatedAt: "Just now" },
            },
          };
        }

        case "error": {
          const errBlock = {
            id: `err-${event.seq || Date.now()}`,
            type: "error" as const,
            message: event.message,
            provider: thread.activeProvider,
          };
          const lastIdx = msgs.length - 1;
          const nextMsgs =
            lastIdx >= 0 && msgs[lastIdx].role === "assistant"
              ? msgs.map((m, i) =>
                  i === lastIdx ? { ...m, blocks: [...m.blocks, errBlock] } : m,
                )
              : [
                  ...msgs,
                  {
                    id: `msg-err-${event.seq || Date.now()}`,
                    threadId: event.threadId,
                    role: "assistant" as const,
                    provider: thread.activeProvider,
                    model: thread.activeModel,
                    createdAt: "Just now",
                    blocks: [errBlock],
                  },
                ];
          return {
            messagesByThread: {
              ...s.messagesByThread,
              [event.threadId]: nextMsgs,
            },
            threads: {
              ...s.threads,
              [event.threadId]: {
                ...thread,
                status: "error",
                updatedAt: "Just now",
              },
            },
          };
        }

        default:
          return s;
      }
    });
  },
}));
