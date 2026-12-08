import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createProviderProfileDir,
  detectInstalledProviders,
  installManagedProviderCli,
  uninstallManagedProviderCli,
  updateProviderCliNative,
} from "../../lib/tauri";
import type { ProviderAccount, ProviderId } from "../contracts/types";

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
  gemini: runtime("gemini", "Gemini CLI", "gemini", "GEMINI_CLI_HOME", false),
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
  gemini: [],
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

/** Providers whose CLI is distributed by a native installer rather than npm. */
export const NATIVE_INSTALLER_URLS: Partial<Record<ProviderId, string>> = {
  antigravity: "https://antigravity.google/download",
};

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
  addAccount: (providerId: ProviderId, label: string, email: string) => Promise<ProviderAccount>;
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
          const nativeRes = await installManagedProviderCli(providerId);
          if (!nativeRes) {
            throw new Error("Installing providers requires the ZetaCode desktop app.");
          }
          set((s) => {
            const cur = s.runtimes[providerId];
            if (!cur) return s;
            return {
              runtimes: {
                ...s.runtimes,
                [providerId]: {
                  ...cur,
                  installed: true,
                  enabled: true,
                  source: "managed",
                  version: null,
                  executablePath: nativeRes.executablePath,
                  busyAction: null,
                },
              },
            };
          });
          // Re-scan so the card shows the real `--version` instead of a placeholder
          await get().scanLocalProviders();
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

      addAccount: async (providerId, label, email) => {
        const safeSlug =
          label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || `profile-${Date.now()}`;
        const realDir = await createProviderProfileDir(providerId, safeSlug).catch(() => null);
        const runtime = get().runtimes[providerId];
        const existing = get().accountsByProvider[providerId] ?? [];

        const account: ProviderAccount = {
          id: `acc-${providerId}-${Date.now()}`,
          providerId,
          label: label.trim(),
          email: email.trim(),
          profileDir: realDir ?? `~/.zetacode/profiles/${providerId}/${safeSlug}`,
          envHint: `${runtime?.envIsolationVar ?? "PROFILE_DIR"} isolated`,
          isDefault: existing.length === 0,
        };

        set((s) => ({
          accountsByProvider: {
            ...s.accountsByProvider,
            [providerId]: [...(s.accountsByProvider[providerId] ?? []), account],
          },
        }));
        return account;
      },

      removeAccount: (providerId, accountId) => {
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
      version: 2,
      // v0 → v2: drop placeholder accounts and fake "installed" runtimes from earlier builds.
      // Runtimes are reset to "not installed"; the startup scan repopulates the real ones.
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ProvidersState>;
        if (version >= 2) return state as ProvidersState;
        const accounts: Record<ProviderId, ProviderAccount[]> = { ...INITIAL_ACCOUNTS };
        for (const [pid, list] of Object.entries(state.accountsByProvider ?? {})) {
          accounts[pid] = list.filter((a) => !LEGACY_SEEDED_ACCOUNT_IDS.has(a.id));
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
