import { useEffect } from "react";
import { useProvidersStore } from "../core/store/useProvidersStore";
import { useSettingsStore } from "../core/store/useSettingsStore";
import { useZetaStore } from "../core/store/useZetaStore";
import { isTauriRuntime } from "../lib/tauri";

/**
 * Background health check: re-detects provider CLIs (installed, versions, sign-in) and
 * reloads harnesses (incl. ACP agents) every `providerHealthIntervalSec`. 0 disables it.
 */
export function useProviderHealthCheck(): void {
  const seconds = useSettingsStore((s) => s.providerHealthIntervalSec);
  useEffect(() => {
    if (!isTauriRuntime() || seconds <= 0) return;
    const id = window.setInterval(() => {
      // Skip while hidden so a minimised app doesn't spawn `--version` probes for nothing.
      if (document.visibilityState === "hidden") return;
      const providers = useProvidersStore.getState();
      void providers
        .scanLocalProviders()
        .then(() => providers.refreshIdentities())
        .catch(() => undefined);
      void useZetaStore.getState().refreshHarnesses();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [seconds]);
}
