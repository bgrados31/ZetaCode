import { useState } from "react";
import { Globe, Plus, Terminal, Trash2 } from "lucide-react";
import {
  AsciiMatrixSurface,
  Badge,
  Button,
  DecodeText,
  GitHubIcon,
  Input,
  ToggleSwitch,
} from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";

/**
 * MCP Server management panel — share stdio (`npx`) and remote (`https`) tool
 * servers cleanly across Claude Code, Codex, OpenCode, and Antigravity.
 */
export function McpServersPanel() {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("http");
  const [target, setTarget] = useState("");

  const mcpServers = useSettingsStore((s) => s.mcpServers);
  const addMcpServer = useSettingsStore((s) => s.addMcpServer);
  const toggleMcpServer = useSettingsStore((s) => s.toggleMcpServer);
  const removeMcpServer = useSettingsStore((s) => s.removeMcpServer);
  const showToast = useZetaStore((s) => s.showToast);

  const enabledCount = mcpServers.filter((m) => m.enabled).length;

  const handleAdd = () => {
    if (!name.trim() || !target.trim()) return;
    addMcpServer({
      name: name.trim(),
      transport,
      target: target.trim(),
      enabled: true,
      sharedAcrossProviders: true,
    });
    showToast(`Added MCP server "${name.trim()}"`);
    setName("");
    setTarget("");
    setAdding(false);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">MCP Servers</h1>
        <p className="text-xs text-muted mt-1">
          Connect Model Context Protocol tool servers once and share them across every agent harness.
        </p>
      </div>

      {/* Fixed-height Matrix Header */}
      <div className="relative overflow-hidden rounded-xl border border-edge-strong bg-terminal h-11 px-3.5 flex items-center justify-between gap-3">
        <AsciiMatrixSurface mode="continuous" opacity={0.18} />
        <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink/90 truncate">
            <DecodeText
              text={`MCP BRIDGE · ${enabledCount}/${mcpServers.length} ACTIVE`}
              durationMs={280}
            />
          </span>
        </div>
        <Button
          variant="secondary"
          size="xs"
          onClick={() => setAdding((v) => !v)}
          className="relative z-10 shrink-0"
        >
          <Plus className="h-3 w-3 text-accent" />
          <span>Add Server</span>
        </Button>
      </div>

      {/* Inline Add Form */}
      {adding && (
        <div className="rounded-2xl border border-accent/35 bg-card/85 p-4 space-y-3 animate-[deckReveal_200ms_cubic-bezier(0.22,1,0.36,1)_both]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Server name (e.g. Supabase)"
            />
            <div className="flex gap-1.5 sm:col-span-2">
              <Button
                variant={transport === "http" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setTransport("http")}
                className="flex-1"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Remote HTTPS</span>
              </Button>
              <Button
                variant={transport === "stdio" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setTransport("stdio")}
                className="flex-1"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>Local stdio</span>
              </Button>
            </div>
          </div>

          <Input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder={
              transport === "http"
                ? "https://mcp.example.com/sse"
                : "npx -y @modelcontextprotocol/server-postgres"
            }
          />

          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="xs" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="xs"
              disabled={!name.trim() || !target.trim()}
              onClick={handleAdd}
            >
              Save MCP Server
            </Button>
          </div>
        </div>
      )}

      {/* Server List */}
      <div className="space-y-2">
        {mcpServers.map((srv) => {
          const isGitHub =
            srv.name.toLowerCase().includes("github") ||
            srv.target.toLowerCase().includes("github");
          return (
            <div
              key={srv.id}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-edge bg-card/70 hover:border-edge-strong transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex items-center justify-center h-7 w-7 rounded-[7px] border border-edge bg-shell/80 text-muted shrink-0">
                  {isGitHub ? (
                    <GitHubIcon size={15} className="text-ink" />
                  ) : srv.transport === "http" ? (
                    <Globe className="h-3.5 w-3.5" />
                  ) : (
                    <Terminal className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full shrink-0",
                        srv.enabled ? "bg-success" : "bg-faint/40",
                      )}
                    />
                    <span className="text-sm font-medium text-ink truncate">
                      {srv.name}
                    </span>
                    <Badge variant="muted">
                      {srv.transport === "http" ? "HTTPS" : "stdio"}
                    </Badge>
                  </div>
                  <div className="font-mono text-[11px] text-faint truncate">
                    {srv.target}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <ToggleSwitch
                  checked={srv.enabled}
                  onChange={() => toggleMcpServer(srv.id)}
                  ariaLabel={`Toggle ${srv.name}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    removeMcpServer(srv.id);
                    showToast(`Removed MCP server "${srv.name}"`);
                  }}
                  title="Remove MCP server"
                  className="flex items-center justify-center h-6 w-6 rounded-md text-faint hover:text-danger hover:bg-raised transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
