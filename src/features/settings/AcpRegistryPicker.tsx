import { useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Bot, ExternalLink, Loader2, Search, Terminal } from "lucide-react";
import { Button, Input } from "../../components/ui";
import type { AcpAgent, AcpAgentsApi, AcpRegistryEntry } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";

/** Agent icon from the registry, with a neutral fallback when it is missing or fails to load. */
export function AcpAgentIcon({ src, size = 28 }: { src?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      style={{ width: size, height: size }}
      className="flex items-center justify-center rounded-lg border border-edge bg-raised shrink-0 overflow-hidden"
    >
      {src && !failed ? (
        <img src={src} alt="" onError={() => setFailed(true)} className="zc-acp-icon h-3/5 w-3/5 object-contain" />
      ) : (
        <Bot className="h-3.5 w-3.5 text-muted" />
      )}
    </span>
  );
}

/**
 * Add ACP agents from the official registry (installed per platform by the daemon) or as a
 * local command. Every added agent becomes a selectable harness in the chat.
 */
export function AcpRegistryPicker({ api, onAdded }: { api: AcpAgentsApi; onAdded: (agent: AcpAgent) => void }) {
  const showToast = useZetaStore((s) => s.showToast);
  const [entries, setEntries] = useState<AcpRegistryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .listRegistry()
      .then((list) => alive && setEntries(list))
      .catch((err: unknown) => alive && setError(String(err instanceof Error ? err.message : err)));
    return () => {
      alive = false;
    };
  }, [api]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = entries ?? [];
    return q ? list.filter((e) => `${e.name} ${e.description ?? ""}`.toLowerCase().includes(q)) : list;
  }, [entries, query]);

  const add = async (run: () => Promise<AcpAgent>, key: string) => {
    setBusyId(key);
    try {
      const agent = await run();
      showToast(`${agent.name} ${tx("added — pick it in the chat's agent menu")}`);
      onAdded(agent);
    } catch (err) {
      showToast(String(err instanceof Error ? err.message : err));
    } finally {
      setBusyId(null);
    }
  };

  const addManual = () => {
    const [cmd, ...args] = command.trim().split(/\s+/);
    if (!name.trim() || !cmd) return;
    void add(() => api.addManual({ name: name.trim(), command: cmd, args }), "manual");
  };

  return (
    <div className="p-4 space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex flex-1 min-w-0 items-center gap-2 px-3 h-9 rounded-xl border border-edge bg-terminal">
          <Search className="h-3.5 w-3.5 text-faint shrink-0" />
          <input
            autoFocus
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx("Search agents…")}
            className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-faint focus:outline-none"
          />
        </div>
        <Button variant={manual ? "primary" : "secondary"} size="sm" onClick={() => setManual((v) => !v)} className="shrink-0">
          <Terminal className="h-3.5 w-3.5" />
          <span>{tx("Local ACP command")}</span>
        </Button>
      </div>

      {manual && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2 p-3 rounded-xl border border-edge bg-card/60">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={tx("Name, e.g. Gemini")} />
          <Input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="gemini --acp" className="font-mono" />
          <Button variant="primary" size="sm" disabled={!name.trim() || !command.trim() || busyId !== null} onClick={addManual}>
            {busyId === "manual" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : tx("Add")}
          </Button>
        </div>
      )}

      <div className="max-h-[50vh] overflow-y-auto divide-y divide-edge/60 rounded-xl border border-edge bg-card/60">
        {error && <div className="px-4 py-6 text-center text-xs text-danger">{error}</div>}
        {!error && entries === null && (
          <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-faint">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{tx("Loading the ACP registry…")}</span>
          </div>
        )}
        {filtered.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-raised/35 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <AcpAgentIcon src={e.icon} />
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-ink truncate">{e.name}</span>
                  <span className="font-mono text-[9.5px] text-faint shrink-0">v{e.version}</span>
                </div>
                <div className="text-[11px] text-faint truncate">{e.description}</div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {(e.website ?? e.repository) && (
                <button
                  type="button"
                  onClick={() => void openUrl(e.website ?? e.repository ?? "").catch(() => undefined)}
                  title={tx("Open website")}
                  className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
              <Button variant="secondary" size="xs" disabled={busyId !== null} onClick={() => void add(() => api.addFromRegistry(e.id), e.id)}>
                {busyId === e.id ? <Loader2 className="h-3 w-3 animate-spin" /> : tx("Add")}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-faint">
        {tx("Agents from the official Agent Client Protocol registry. Prebuilt binaries are downloaded and checksum-verified; others run with npx or uvx.")}
      </p>
    </div>
  );
}
