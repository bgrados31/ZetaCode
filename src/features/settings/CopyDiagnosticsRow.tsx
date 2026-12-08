import { useState } from "react";
import { ClipboardCopy } from "lucide-react";
import { Button } from "../../components/ui";
import { useProvidersStore } from "../../core/store/useProvidersStore";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";
import { isTauriRuntime } from "../../lib/tauri";

const DAEMON_HEALTH_URL = "http://127.0.0.1:3774/api/zeta/health";

async function probeDaemon(): Promise<string> {
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch(DAEMON_HEALTH_URL, { signal: ctrl.signal });
    window.clearTimeout(timer);
    if (!res.ok) return `HTTP ${res.status}`;
    const body: unknown = await res.json().catch(() => null);
    const version =
      body && typeof body === "object" && "version" in body ? String((body as { version: unknown }).version) : "?";
    return `ok (v${version})`;
  } catch {
    return "unreachable";
  }
}

/**
 * Builds a support report that is safe to paste into a public issue: versions, platform and
 * which CLIs were detected. Account emails, paths and project names are deliberately left out.
 */
async function buildDiagnostics(): Promise<string> {
  const settings = useSettingsStore.getState();
  const { runtimes, accountsByProvider } = useProvidersStore.getState();
  const providers = Object.values(runtimes)
    .filter((r) => r.installed)
    .map((r) => {
      const accounts = accountsByProvider[r.id] ?? [];
      const signedIn = accounts.filter((a) => a.status === "signed-in").length;
      return `  - ${r.displayName}: ${r.version ?? "unknown version"} (${r.source}), ${signedIn}/${accounts.length} accounts signed in`;
    });
  return [
    "ZetaCode diagnostics",
    `- App: v${__APP_VERSION__} (${isTauriRuntime() ? "desktop" : "browser"})`,
    `- Platform: ${navigator.userAgent}`,
    `- Language: ${settings.language} · Theme: ${settings.theme}`,
    `- Backend: ${settings.backendMode} · Daemon: ${await probeDaemon()}`,
    `- Projects: ${useZetaStore.getState().projects.length} · Threads: ${useZetaStore.getState().threadOrder.length}`,
    `- MCP servers enabled: ${settings.mcpServers.filter((m) => m.enabled).length}`,
    "- Providers detected:",
    ...(providers.length ? providers : ["  (none)"]),
  ].join("\n");
}

/** About-section row: copies a privacy-safe diagnostics report for bug reports. */
export function CopyDiagnosticsRow() {
  const showToast = useZetaStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const handleCopy = async () => {
    setBusy(true);
    try {
      await navigator.clipboard.writeText(await buildDiagnostics());
      showToast(tx("Diagnostics copied to clipboard"));
    } catch (err) {
      showToast(`${tx("Could not copy diagnostics")}: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-edge">
      <div className="min-w-0">
        <div className="text-xs font-medium text-ink">{tx("Diagnostics")}</div>
        <div className="text-[11px] text-faint">
          {tx("Versions, platform and detected providers for bug reports. No emails or file paths.")}
        </div>
      </div>
      <Button variant="secondary" size="xs" disabled={busy} onClick={() => void handleCopy()}>
        <ClipboardCopy className="h-3.5 w-3.5 text-accent" />
        <span>{tx("Copy diagnostics")}</span>
      </Button>
    </div>
  );
}
