import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createProviderProfileDir,
  detectInstalledProviders,
  installProviderCliNative,
  uninstallManagedProviderCli,
  getProviderIdentityNative,
  removeProviderProfileNative,
  updateProviderCliNative,
  type ProviderIdentity,
} from "../../lib/tauri";
import type { ProviderAccount, ProviderId } from "../contracts/types";
import { useLoginModalStore } from "./useLoginModalStore";

export type ProviderInstallSource = "system" | "managed" | "none";

export interface ProviderRuntimeRecord {
  id: ProviderId;
  displayName: string;
  cliCommand: string;
  envIsolationVar: string;
  enabled: boolean;
  onlyZetaMcp: boolean;
  nativeSubagents: boolean;
  installed: boolean;
  source: ProviderInstallSource;
  version: string | null;
  executablePath: string | null;
  busyAction?: "installing" | "updating" | "uninstalling" | null;
}

/**
 * Extracts a clean semver string like "v2.1.337" from raw CLI `--version` output
 * (e.g. "2.1.337 (Claude Code)", "codex-cli 0.174.0", "opencode v2.4.5").
 */
export function formatCliVersion(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Placeholder values are not versions; callers render their own "Installed" label
  if (!trimmed || trimmed === "managed" || trimmed === "latest") return null;
  const m = trimmed.match(/v?(\d+\.\d+\.\d+(?:-[\w.]+)?)/i);
  if (m) return `v${m[1]}`;
  return trimmed.slice(0, 24);
}

/** Providers ZetaCode knows how to detect out of the box. All start "not installed";
 * real state only ever comes from a PC scan (`detect_installed_providers`). */
function runtime(
  id: ProviderId,
  displayName: string,
  cliCommand: string,
  envIsolationVar: string,
  nativeSubagents: boolean,
): ProviderRuntimeRecord {
  return {
    id,
    displayName,
    cliCommand,
    envIsolationVar,
    enabled: false,
    onlyZetaMcp: true,
    nativeSubagents,
    installed: false,
    source: "none",
    version: null,
    executablePath: null,
  };
}

const INITIAL_RUNTIMES: Record<ProviderId, ProviderRuntimeRecord> = {
  "claude-code": runtime("claude-code", "Claude Code", "claude", "CLAUDE_CONFIG_DIR", true),
  codex: runtime("codex", "Codex", "codex", "CODEX_HOME", false),
  antigravity: runtime("antigravity", "Antigravity", "agy", "ANTIGRAVITY_HOME", true),
  opencode: runtime("opencode", "OpenCode", "opencode", "OPENCODE_CONFIG_DIR", true),
};

/** Extra CLIs the native scanner recognises; added to the list automatically once found. */
const DETECTABLE_EXTRAS: Record<ProviderId, ProviderRuntimeRecord> = {
  devin: runtime("devin", "Devin", "devin", "DEVIN_HOME", true),
  cursor: runtime("cursor", "Cursor Agent", "cursor-agent", "CURSOR_CONFIG_DIR", false),
  grok: runtime("grok", "Grok CLI", "grok", "GROK_HOME", false),
  aider: runtime("aider", "Aider", "aider", "AIDER_CONFIG_DIR", false),
  ollama: runtime("ollama", "Ollama Local", "ollama", "OLLAMA_HOME", false),
};

/** Accounts are only ever created by the user (each maps to an isolated profile dir). */
const INITIAL_ACCOUNTS: Record<ProviderId, ProviderAccount[]> = {
  "claude-code": [],
  antigravity: [],
  codex: [],
  opencode: [],
};

/** Ids of placeholder accounts shipped in ≤ v0.3.0; purged from persisted state on upgrade. */
const LEGACY_SEEDED_ACCOUNT_IDS = new Set([
  "acc-claude-1",
  "acc-claude-2",
  "acc-agy-1",
  "acc-agy-2",
  "acc-codex-1",
  "acc-opencode-1",
]);

/** Official download pages, used only when a one-click install isn't available on this system. */
export const NATIVE_INSTALLER_URLS: Partial<Record<ProviderId, string>> = {
  antigravity: "https://antigravity.google/download",
  "claude-code": "https://docs.anthropic.com/en/docs/claude-code/setup",
  codex: "https://github.com/openai/codex",
  opencode: "https://opencode.ai/download",
};

/** Providers whose official CLI exposes a sign-in flow ZetaCode can open. */
export const CLI_LOGIN_PROVIDERS: ReadonlySet<ProviderId> = new Set([
  "claude-code",
  "codex",
  "opencode",
]);

type SetState = (fn: (s: ProvidersState) => Partial<ProvidersState>) => void;
type GetState = () => ProvidersState;

function identityPatch(id: ProviderIdentity): Partial<ProviderAccount> {
  return {
    status: id.signedIn ? "signed-in" : "signed-out",
    email: id.email ?? "",
    plan: id.plan ?? undefined,
    detail: id.detail ?? undefined,
  };
}

function patchAccount(
  set: SetState,
  providerId: ProviderId,
  accountId: string,
  patch: Partial<ProviderAccount>,
) {
  set((s) => ({
    accountsByProvider: {
      ...s.accountsByProvider,
      [providerId]: (s.accountsByProvider[providerId] ?? []).map((a) =>
        a.id === accountId ? { ...a, ...patch } : a,
      ),
    },
  }));
}

function upsertSystemAccount(set: SetState, providerId: ProviderId, id: ProviderIdentity) {
  set((s) => {
    const list = s.accountsByProvider[providerId] ?? [];
    const sysId = `sys-${providerId}`;
    const existing = list.find((a) => a.id === sysId);
    if (!id.signedIn && !existing) return {};
    const others = list.filter((a) => a.id !== sysId);
    const account: ProviderAccount = {
      id: sysId,
      providerId,
      label: "Default login",
      envHint: "System default session",
      isSystem: true,
      isDefault: existing?.isDefault ?? !others.some((a) => a.isDefault),
      ...identityPatch(id),
      email: id.email ?? "",
    };
    return {
      accountsByProvider: { ...s.accountsByProvider, [providerId]: [account, ...others] },
    };
  });
}

const pollers = new Map<string, number>();

function stopPolling(accountId: string) {
  const timer = pollers.get(accountId);
  if (timer !== undefined) window.clearInterval(timer);
  pollers.delete(accountId);
}

/** Watches an isolated profile until the user finishes the browser sign-in (max 10 min). */
function pollIdentity(get: GetState, set: SetState, providerId: ProviderId, accountId: string) {
  stopPolling(accountId);
  const startedAt = Date.now();
  const timer = window.setInterval(async () => {
    const acc = (get().accountsByProvider[providerId] ?? []).find((a) => a.id === accountId);
    if (!acc) return stopPolling(accountId);
    const id = await getProviderIdentityNative(providerId, acc.profileDir).catch(() => null);
    if (id?.signedIn) {
      stopPolling(accountId);
      patchAccount(set, providerId, accountId, identityPatch(id));
    } else if (Date.now() - startedAt > 10 * 60_000) {
      stopPolling(accountId);
      patchAccount(set, providerId, accountId, { status: "signed-out" });
    }
  }, 3000);
  pollers.set(accountId, timer);
}

interface ProvidersState {
  runtimes: Record<ProviderId, ProviderRuntimeRecord>;
  accountsByProvider: Record<ProviderId, ProviderAccount[]>;
  scanning: boolean;
  lastScannedAt: string | null;

  scanLocalProviders: () => Promise<number>;
  addProviderToList: (record: ProviderRuntimeRecord) => void;
  toggleProviderEnabled: (providerId: ProviderId) => void;
  updateProviderSetting: (
    providerId: ProviderId,
    patch: Partial<Pick<ProviderRuntimeRecord, "onlyZetaMcp" | "nativeSubagents">>,
  ) => void;
  installManagedProvider: (providerId: ProviderId) => Promise<void>;
  updateProvider: (providerId: ProviderId) => Promise<void>;
  uninstallManagedProvider: (providerId: ProviderId) => Promise<void>;
  /** Creates an isolated profile and opens the provider's official sign-in for it. */
  addAccount: (providerId: ProviderId) => Promise<ProviderAccount>;
  /** (Re)opens the official sign-in for an account and watches for it to complete. */
  signInAccount: (providerId: ProviderId, accountId: string) => Promise<void>;
  /** Re-reads every account's identity (email/plan) from the provider CLIs. */
  refreshIdentities: () => Promise<void>;
  removeAccount: (providerId: ProviderId, accountId: string) => void;
  setDefaultAccount: (providerId: ProviderId, accountId: string) => void;
}

export const useProvidersStore = create<ProvidersState>()(
  persist(
    (set, get) => ({
      runtimes: INITIAL_RUNTIMES,
      accountsByProvider: INITIAL_ACCOUNTS,
      scanning: false,
      lastScannedAt: null,

      scanLocalProviders: async () => {
        set({ scanning: true });
        try {
          const detected = await detectInstalledProviders();
          if (detected && detected.length > 0) {
            const rustToZetaId: Record<string, ProviderId> = {
              claude: "claude-code",
              codex: "codex",
              opencode: "opencode",
              antigravity: "antigravity",
              gemini: "gemini",
            };
            let foundCount = 0;
            set((s) => {
              const next = { ...s.runtimes };
              for (const item of detected) {
                const key = rustToZetaId[item.id] ?? item.id;
                const existing =
                  next[key] ?? (item.installed ? DETECTABLE_EXTRAS[key] : undefined);
                if (!existing) continue;
                if (item.installed) foundCount += 1;
                next[key] = {
                  ...existing,
                  installed: item.installed,
                  // Newly found CLIs start enabled; keep the user's toggle for already-known ones
                  enabled: item.installed ? (existing.installed ? existing.enabled : true) : false,
                  source: item.source,
                  version: formatCliVersion(item.version) ?? formatCliVersion(existing.version),
                  executablePath: item.executablePath,
                };
              }
              return {
                runtimes: next,
                scanning: false,
                lastScannedAt: new Date().toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              };
            });
            return foundCount;
          }

          // Browser/Vite preview: no native scan available, keep the current (empty) state
          const count = Object.values(get().runtimes).filter((r) => r.installed).length;
          set({
            scanning: false,
            lastScannedAt: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
          });
          return count;
        } catch {
          set({ scanning: false });
          return 0;
        }
      },

      addProviderToList: (record) => {
        set((s) => ({
          runtimes: {
            ...s.runtimes,
            [record.id]: record,
          },
          accountsByProvider: {
            ...s.accountsByProvider,
            [record.id]: s.accountsByProvider[record.id] ?? [],
          },
        }));
      },

      toggleProviderEnabled: (providerId) => {
        set((s) => {
          const cur = s.runtimes[providerId];
          if (!cur) return s;
          return {
            runtimes: {
              ...s.runtimes,
              [providerId]: { ...cur, enabled: !cur.enabled },
            },
          };
        });
      },

      updateProviderSetting: (providerId, patch) => {
        set((s) => {
          const cur = s.runtimes[providerId];
          if (!cur) return s;
          return {
            runtimes: {
              ...s.runtimes,
              [providerId]: { ...cur, ...patch },
            },
          };
        });
      },

      installManagedProvider: async (providerId) => {
        set((s) => ({
          runtimes: {
            ...s.runtimes,
            [providerId]: { ...s.runtimes[providerId], busyAction: "installing" },
          },
        }));
        try {
          const ok = await installProviderCliNative(providerId);
          if (!ok) {
            throw new Error("Installing providers requires the ZetaCode desktop app.");
          }
          // Keep busyAction active while scanning so the button never flickers back to "Install"
          set((s) => ({
            runtimes: {
              ...s.runtimes,
              [providerId]: {
                ...s.runtimes[providerId],
                installed: true,
                enabled: true,
              },
            },
          }));
          // Re-scan so the card shows the real install path and `--version`
          await get().scanLocalProviders();
          set((s) => ({
            runtimes: {
              ...s.runtimes,
              [providerId]: { ...s.runtimes[providerId], busyAction: null },
            },
          }));
        } catch (err) {
          set((s) => ({
            runtimes: {
              ...s.runtimes,
              [providerId]: { ...s.runtimes[providerId], busyAction: null },
            },
          }));
          throw err;
        }
      },

      updateProvider: async (providerId) => {
        set((s) => ({
          runtimes: {
            ...s.runtimes,
            [providerId]: { ...s.runtimes[providerId], busyAction: "updating" },
          },
        }));
        const clearBusy = () =>
          set((s) => {
            const cur = s.runtimes[providerId];
            if (!cur) return s;
            return { runtimes: { ...s.runtimes, [providerId]: { ...cur, busyAction: null } } };
          });
        try {
          const res = await updateProviderCliNative(providerId);
          if (res === null) {
            throw new Error("Updating providers requires the ZetaCode desktop app.");
          }
          clearBusy();
          await get().scanLocalProviders();
        } catch (err) {
          clearBusy();
          throw err;
        }
      },

      uninstallManagedProvider: async (providerId) => {
        set((s) => ({
          runtimes: {
            ...s.runtimes,
            [providerId]: { ...s.runtimes[providerId], busyAction: "uninstalling" },
          },
        }));
        try {
          const removed = await uninstallManagedProviderCli(providerId);
          if (!removed) {
            throw new Error("Uninstalling providers requires the ZetaCode desktop app.");
          }
          set((s) => {
            const cur = s.runtimes[providerId];
            if (!cur) return s;
            return {
              runtimes: {
                ...s.runtimes,
                [providerId]: {
                  ...cur,
                  installed: false,
                  source: "none",
                  version: null,
                  executablePath: null,
                  busyAction: null,
                },
              },
            };
          });
        } catch (err) {
          set((s) => ({
            runtimes: {
              ...s.runtimes,
              [providerId]: { ...s.runtimes[providerId], busyAction: null },
            },
          }));
          throw err;
        }
      },

      addAccount: async (providerId) => {
        const existing = get().accountsByProvider[providerId] ?? [];
        const slug = `account-${Date.now().toString(36)}`;
        const profileDir = await createProviderProfileDir(providerId, slug);
        if (!profileDir) throw new Error("Adding accounts requires the ZetaCode desktop app.");
        const runtime = get().runtimes[providerId];

        const account: ProviderAccount = {
          id: `acc-${providerId}-${Date.now()}`,
          providerId,
          label: `Account ${existing.length + 1}`,
          email: "",
          profileDir,
          envHint: `${runtime?.envIsolationVar ?? "PROFILE_DIR"} isolated`,
          isDefault: existing.length === 0,
          status: "pending",
        };
        set((s) => ({
          accountsByProvider: {
            ...s.accountsByProvider,
            [providerId]: [...(s.accountsByProvider[providerId] ?? []), account],
          },
        }));
        await get().signInAccount(providerId, account.id);
        return account;
      },

      signInAccount: async (providerId, accountId) => {
        const acc = (get().accountsByProvider[providerId] ?? []).find((a) => a.id === accountId);
        if (!acc) return;
        const rt = get().runtimes[providerId];
        patchAccount(set, providerId, accountId, { status: "pending" });
        useLoginModalStore.getState().openProviderLogin(
          providerId,
          rt?.displayName ?? providerId,
          acc.profileDir,
          () => {
            void get().refreshIdentities();
          },
        );
        pollIdentity(get, set, providerId, accountId);
      },

      refreshIdentities: async () => {
        const { runtimes } = get();
        await Promise.all(
          Object.values(runtimes)
            .filter((rt) => rt.installed && CLI_LOGIN_PROVIDERS.has(rt.id))
            .map(async (rt) => {
              // The CLI's own default login appears as a non-removable "system" account
              const sys = await getProviderIdentityNative(rt.id).catch(() => null);
              if (sys) upsertSystemAccount(set, rt.id, sys);
              for (const acc of get().accountsByProvider[rt.id] ?? []) {
                // Skip only accounts whose sign-in is being watched right now
                if (acc.isSystem || !acc.profileDir || pollers.has(acc.id)) continue;
                const id = await getProviderIdentityNative(rt.id, acc.profileDir).catch(() => null);
                if (id) patchAccount(set, rt.id, acc.id, identityPatch(id));
              }
            }),
        );
      },

      removeAccount: (providerId, accountId) => {
        stopPolling(accountId);
        const acc = (get().accountsByProvider[providerId] ?? []).find((a) => a.id === accountId);
        if (acc?.isSystem) return;
        // Delete the isolated profile so its stored login doesn't linger on disk
        if (acc?.profileDir) void removeProviderProfileNative(acc.profileDir).catch(() => undefined);
        set((s) => {
          const filtered = (s.accountsByProvider[providerId] ?? []).filter(
            (a) => a.id !== accountId,
          );
          if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
            filtered[0] = { ...filtered[0], isDefault: true };
          }
          return {
            accountsByProvider: {
              ...s.accountsByProvider,
              [providerId]: filtered,
            },
          };
        });
      },

      setDefaultAccount: (providerId, accountId) => {
        set((s) => ({
          accountsByProvider: {
            ...s.accountsByProvider,
            [providerId]: (s.accountsByProvider[providerId] ?? []).map((a) => ({
              ...a,
              isDefault: a.id === accountId,
            })),
          },
        }));
      },
    }),
    {
      name: "zetacode-providers-v1",
      version: 4,
      // v0 → v2: drop placeholder accounts and fake "installed" runtimes from earlier builds.
      // v2 → v3: emails were typed by hand; clear them so identity is re-read from the CLIs.
      // v3 → v4: drop Gemini CLI from default built-in providers.
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ProvidersState>;
        if (version === 3) {
          const runtimes = { ...(state.runtimes ?? {}) };
          delete runtimes.gemini;
          const accounts = { ...(state.accountsByProvider ?? {}) };
          delete accounts.gemini;
          return { ...state, runtimes, accountsByProvider: accounts } as ProvidersState;
        }
        if (version === 2) {
          const accounts: Record<ProviderId, ProviderAccount[]> = {};
          for (const [pid, list] of Object.entries(state.accountsByProvider ?? {})) {
            if (pid === "gemini") continue;
            accounts[pid] = list.map((a) => ({ ...a, email: "", status: undefined }));
          }
          const runtimes = { ...(state.runtimes ?? {}) };
          delete runtimes.gemini;
          return { ...state, runtimes, accountsByProvider: accounts } as ProvidersState;
        }
        if (version >= 4) return state as ProvidersState;
        const accounts: Record<ProviderId, ProviderAccount[]> = { ...INITIAL_ACCOUNTS };
        for (const [pid, list] of Object.entries(state.accountsByProvider ?? {})) {
          accounts[pid] = list
            .filter((a) => !LEGACY_SEEDED_ACCOUNT_IDS.has(a.id))
            .map((a) => ({ ...a, email: "", status: undefined }));
        }
        const runtimes: Record<ProviderId, ProviderRuntimeRecord> = { ...INITIAL_RUNTIMES };
        for (const [pid, rt] of Object.entries(state.runtimes ?? {})) {
          // Keep user-added custom providers, but never trust previously persisted install state
          runtimes[pid] = {
            ...(INITIAL_RUNTIMES[pid] ?? rt),
            enabled: false,
            installed: false,
            source: "none",
            version: null,
            executablePath: null,
            busyAction: null,
          };
        }
        return { ...state, runtimes, accountsByProvider: accounts, lastScannedAt: null } as ProvidersState;
      },
      partialize: (s) => ({
        runtimes: s.runtimes,
        accountsByProvider: s.accountsByProvider,
        lastScannedAt: s.lastScannedAt,
      }),
    },
  ),
);
