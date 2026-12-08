import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import type { AcpAgent } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";
import { AcpAgentIcon } from "./AcpRegistryPicker";

/**
 * The ACP agents this user added. Shown only when the backend supports ACP; `version` bumps
 * after the Add dialog adds one so the list reloads.
 */
export function AcpAgentsSection({ version }: { version: number }) {
  const api = useZetaStore((s) => s.adapter.acp);
  const refreshHarnesses = useZetaStore((s) => s.refreshHarnesses);
  const showToast = useZetaStore((s) => s.showToast);
  const [agents, setAgents] = useState<AcpAgent[]>([]);

  const load = useCallback(() => {
    if (!api) return;
    void api.listAgents().then(setAgents).catch(() => setAgents([]));
  }, [api]);

  useEffect(load, [load, version]);

  if (!api || agents.length === 0) return null;

  const remove = async (agent: AcpAgent) => {
    try {
      await api.remove(agent.id);
      showToast(`${tx("Removed")} ${agent.name}`);
      load();
      await refreshHarnesses();
    } catch (err) {
      showToast(String(err instanceof Error ? err.message : err));
    }
  };

  return (
    <div className="space-y-2">
      <div className="px-1 text-[11px] font-medium text-faint">{tx("ACP agents")}</div>
      <div className="divide-y divide-edge/70 rounded-2xl border border-edge/80 bg-card/65">
        {agents.map((a) => (
          <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <AcpAgentIcon src={a.icon} size={32} />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-ink truncate">{a.name}</div>
                <div className="font-mono text-[11px] text-faint truncate">
                  {a.source === "registry" ? `ACP registry · v${a.version ?? "?"}` : `${a.command} ${a.args.join(" ")}`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void remove(a)}
              title={tx("Remove")}
              className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
