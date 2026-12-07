import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createProviderProfileDir,
  detectInstalledProviders,
  installManagedProviderCli,
  uninstallManagedProviderCli,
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
  if (!trimmed || trimmed === "managed" || trimmed === "latest") return "Managed";
  const m = trimmed.match(/v?(\d+\.\d+\.\d+(?:-[\w.]+)?)/i);
  if (m) return `v${m[1]}`;
  return trimmed.slice(0, 24);
}

const INITIAL_RUNTIMES: Record<ProviderId, ProviderRuntimeRecord> = {
  "claude-code": {
    id: "claude-code",
    displayName: "Claude Code",
    cliCommand: "claude",
    envIsolationVar: "CLAUDE_CONFIG_DIR",
    enabled: true,
    onlyZetaMcp: true,
    nativeSubagents: true,
    installed: true,
    source: "system",
    version: "v2.1.337",
    executablePath: "C:/Users/Bryan/.local/bin/claude.exe",
  },
  codex: {
    id: "codex",
    displayName: "Codex",
    cliCommand: "codex",
    envIsolationVar: "CODEX_HOME",
    enabled: true,
    onlyZetaMcp: true,
    nativeSubagents: false,
    installed: true,
    source: "system",
    version: "v0.174.0",
    executablePath: null,
  },
  antigravity: {
    id: "antigravity",
    displayName: "Antigravity",
    cliCommand: "agy",
    envIsolationVar: "ANTIGRAVITY_HOME",
    enabled: true,
    onlyZetaMcp: true,
    nativeSubagents: true,
    installed: true,
    source: "system",
    version: "v2.1.4",
    executablePath: null,
  },
  opencode: {
    id: "opencode",
    displayName: "OpenCode",
    cliCommand: "opencode",
    envIsolationVar: "OPENCODE_CONFIG_DIR",
    enabled: true,
    onlyZetaMcp: true,
    nativeSubagents: true,
    installed: true,
    source: "system",
    version: "v2.4.5",
    executablePath: null,
  },
  gemini: {
    id: "gemini",
    displayName: "Gemini CLI",
    cliCommand: "gemini",
    envIsolationVar: "GEMINI_CLI_HOME",
    enabled: false,
    onlyZetaMcp: true,
    nativeSubagents: false,
    installed: false,
    source: "none",
    version: null,
    executablePath: null,
  },
};

const INITIAL_ACCOUNTS: Record<ProviderId, ProviderAccount[]> = {
  "claude-code": [
    {
      id: "acc-claude-1",
      providerId: "claude-code",
      label: "Personal (Max)",
      email: "bryan.personal@gmail.com",
      envHint: "System default session",
      isDefault: true,
    },
    {
      id: "acc-claude-2",
      providerId: "claude-code",
      label: "Work / Backup",
      email: "bryan.dev@zetastudio.io",
      profileDir: "~/.zetacode/profiles/claude-code/work",
      envHint: "CLAUDE_CONFIG_DIR isolated",
      isDefault: false,
    },
  ],
  antigravity: [
    {
      id: "acc-agy-1",
      providerId: "antigravity",
      label: "Primary",
      email: "bryan.main@gmail.com",
      envHint: "System default session",
      isDefault: true,
    },
    {
      id: "acc-agy-2",
      providerId: "antigravity",
      label: "Account #2",
      email: "bryan.alt@gmail.com",
      profileDir: "~/.zetacode/profiles/antigravity/alt",
      envHint: "ANTIGRAVITY_HOME isolated",
      isDefault: false,
    },
  ],
  codex: [
    {
      id: "acc-codex-1",
      providerId: "codex",
      label: "Plus Account",
      email: "bryan.personal@gmail.com",
      envHint: "System default session",
      isDefault: true,
    },
  ],
  opencode: [
    {
      id: "acc-opencode-1",
      providerId: "opencode",
      label: "SubQ Free / Local",
      email: "bryan.personal@gmail.com",
      envHint: "Managed profile",
      isDefault: true,
    },
  ],
  gemini: [],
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
                const existing = next[key];
                if (!existing) continue;
                if (item.installed) foundCount += 1;
                next[key] = {
                  ...existing,
                  installed: item.installed,
                  enabled: item.installed ? (existing.enabled ?? true) : false,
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

          // Browser/Vite fallback: brief simulated scan
          await new Promise((r) => window.setTimeout(r, 550));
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
            await new Promise((r) => window.setTimeout(r, 700));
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
                  version: formatCliVersion(nativeRes?.version) ?? "Managed",
                  executablePath:
                    nativeRes?.executablePath ?? `~/.zetacode/runtimes/${providerId}`,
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

      updateProvider: async (providerId) => {
        set((s) => ({
          runtimes: {
            ...s.runtimes,
            [providerId]: { ...s.runtimes[providerId], busyAction: "updating" },
          },
        }));
        await new Promise((r) => window.setTimeout(r, 700));
        set((s) => {
          const cur = s.runtimes[providerId];
          if (!cur) return s;
          return {
            runtimes: {
              ...s.runtimes,
              [providerId]: {
                ...cur,
                busyAction: null,
              },
            },
          };
        });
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
            await new Promise((r) => window.setTimeout(r, 450));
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
      partialize: (s) => ({
        runtimes: s.runtimes,
        accountsByProvider: s.accountsByProvider,
        lastScannedAt: s.lastScannedAt,
      }),
    },
  ),
);
