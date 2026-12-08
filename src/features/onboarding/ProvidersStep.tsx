import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { ProviderBrandIcon } from "../../components/ui";
import { useT } from "../../lib/i18n";
import {
  detectInstalledProviders,
  isTauriRuntime,
  type DetectedProviderCli,
} from "../../lib/tauri";

export function ProvidersStep() {
  const t = useT();
  const [providers, setProviders] = useState<DetectedProviderCli[] | null>(null);
  const [loading, setLoading] = useState(isTauriRuntime());

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    detectInstalledProviders()
      .then((list) => {
        if (!cancelled) setProviders(list ?? []);
      })
      .catch(() => {
        if (!cancelled) setProviders([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const installed = (providers ?? []).filter((p) => p.installed);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t("setup.providers.desc")}</p>

      {!isTauriRuntime() && (
        <p className="text-xs text-faint">{t("setup.providers.desktopOnly")}</p>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>…</span>
        </div>
      )}

      {!loading && isTauriRuntime() && installed.length === 0 && (
        <p className="text-xs text-faint">{t("setup.providers.none")}</p>
      )}

      {installed.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {installed.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-2.5 min-w-0 px-2.5 py-2 rounded-xl border border-edge bg-card/70"
            >
              <ProviderBrandIcon providerId={p.id} size={24} />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-ink capitalize truncate">{p.id}</div>
                <div className="text-[11px] text-faint truncate">
                  {p.version ?? p.source}
                </div>
              </div>
              <CheckCircle2 className="h-3.5 w-3.5 text-accent shrink-0" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
