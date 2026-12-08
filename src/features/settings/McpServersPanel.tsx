import { useState } from "react";
import {
  Box,
  Check,
  CheckCircle2,
  Database,
  Download,
  Globe,
  Play,
  Plus,
  Search,
  Terminal,
  Trash2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import {
  AsciiSignalBar,
  Badge,
  Button,
  GitHubIcon,
  Input,
  Modal,
  ToggleSwitch,
} from "../../components/ui";
import { useSettingsStore, type McpServerConfig } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";
import {
  importLocalMcpConfigs,
  testMcpServerNative,
  type McpTestResult,
} from "../../lib/tauri";

interface McpPreset {
  id: string;
  name: string;
  tagline: string;
  transport: "stdio" | "http";
  target: string;
  localPort?: number;
  guideNote?: string;
  kind: "blender" | "github" | "db" | "http" | "stdio";
}

const MCP_PRESETS: McpPreset[] = [
  {
    id: "preset-blender",
    name: "Blender",
    tagline: "Control scenes, meshes, materials & Python in Blender",
    transport: "stdio",
    target: "uvx blender-mcp",
    localPort: 9876,
    guideNote: "Requires uvx + Blender MCP addon listening on localhost:9876",
    kind: "blender",
  },
  {
    id: "preset-github",
    name: "GitHub",
    tagline: "Issues, PRs, code search & repository automation",
    transport: "http",
    target: "https://api.githubcopilot.com/mcp/",
    kind: "github",
  },
  {
    id: "preset-playwright",
    name: "Playwright",
    tagline: "Headless browser testing, screenshots & DOM inspection",
    transport: "stdio",
    target: "npx -y @playwright/mcp@latest",
    kind: "stdio",
  },
  {
    id: "preset-context7",
    name: "Context7",
    tagline: "Live up-to-date API docs for any framework or library",
    transport: "stdio",
    target: "npx -y @upstash/context7-mcp",
    kind: "stdio",
  },
  {
    id: "preset-postgres",
    name: "PostgreSQL",
    tagline: "Inspect schemas and run read-only SQL queries locally",
    transport: "stdio",
    target: "npx -y @modelcontextprotocol/server-postgres postgresql://localhost/mydb",
    kind: "db",
  },
  {
    id: "preset-figma",
    name: "Figma",
    tagline: "Read frames, design tokens & component specs directly",
    transport: "http",
    target: "https://mcp.figma.com/mcp",
    kind: "http",
  },
  {
    id: "preset-roblox",
    name: "Roblox Studio",
    tagline: "Inspect instances, scripts & Explorer hierarchy in Studio",
    transport: "stdio",
    target: "npx -y roblox-studio-mcp",
    localPort: 3002,
    guideNote: "Requires Roblox Studio MCP plugin listening on localhost:3002",
    kind: "blender",
  },
  {
    id: "preset-filesystem",
    name: "Filesystem",
    tagline: "Scoped local directory read/write access",
    transport: "stdio",
    target: "npx -y @modelcontextprotocol/server-filesystem",
    kind: "stdio",
  },
];

function McpIcon({
  name,
  target,
  transport,
}: {
  name: string;
  target: string;
  transport: "stdio" | "http";
}) {
  const hay = `${name} ${target}`.toLowerCase();
  if (hay.includes("github")) return <GitHubIcon size={15} className="text-ink" />;
  if (hay.includes("blender") || hay.includes("roblox")) return <Box className="h-3.5 w-3.5 text-ink/90" />;
  if (hay.includes("postgres") || hay.includes("sql") || hay.includes("supabase")) {
    return <Database className="h-3.5 w-3.5 text-ink/90" />;
  }
  if (transport === "http") return <Globe className="h-3.5 w-3.5" />;
  return <Terminal className="h-3.5 w-3.5" />;
}

/**
 * Calm, studio-grade MCP Servers hub:
 * - Single source of truth injected into Claude, Codex, OpenCode & Gemini via ZetaDaemon
 * - 1-Click Presets (Blender, GitHub, Playwright, Context7, Postgres, Figma, Roblox Studio)
 * - 1-Click "Import from PC" (Claude Desktop, Claude Code, Cursor, VS Code, Windsurf)
 * - Live native "Test" handshake (`initialize` + `tools/list` + local app bridge port ping)
 */
export function McpServersPanel() {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"presets" | "custom">("presets");
  const [presetSearch, setPresetSearch] = useState("");
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [target, setTarget] = useState("");
  const [localPort, setLocalPort] = useState("");

  const [importing, setImporting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, McpTestResult>>({});

  const mcpServers = useSettingsStore((s) => s.mcpServers);
  const addMcpServer = useSettingsStore((s) => s.addMcpServer);
  const toggleMcpServer = useSettingsStore((s) => s.toggleMcpServer);
  const removeMcpServer = useSettingsStore((s) => s.removeMcpServer);
  const showToast = useZetaStore((s) => s.showToast);

  const handleAddPreset = (preset: McpPreset) => {
    const exists = mcpServers.some(
      (m) => m.name.toLowerCase() === preset.name.toLowerCase(),
    );
    if (exists) {
      showToast(`${preset.name} is already configured`);
      return;
    }
    addMcpServer({
      name: preset.name,
      transport: preset.transport,
      target: preset.target,
      enabled: true,
      sharedAcrossProviders: true,
      localPort: preset.localPort,
      guideNote: preset.guideNote,
    });
    showToast(`Added ${preset.name} MCP — shared across all providers`);
    setModalOpen(false);
  };

  const handleAddCustom = () => {
    if (!name.trim() || !target.trim()) return;
    const parsedPort = Number.parseInt(localPort.trim(), 10);
    addMcpServer({
      name: name.trim(),
      transport,
      target: target.trim(),
      enabled: true,
      sharedAcrossProviders: true,
      localPort: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
    });
    showToast(`Added MCP server "${name.trim()}"`);
    setName("");
    setTarget("");
    setLocalPort("");
    setModalOpen(false);
  };

  const handleImportFromPc = async () => {
    setImporting(true);
    try {
      const found = await importLocalMcpConfigs();
      if (!found) {
        showToast(tx("Run in Tauri desktop to scan Claude, Cursor & VS Code MCP configs"));
        return;
      }
      let addedCount = 0;
      for (const item of found) {
        const dup = mcpServers.some(
          (m) =>
            m.name.toLowerCase() === item.name.toLowerCase() ||
            m.target.toLowerCase() === item.target.toLowerCase(),
        );
        if (!dup) {
          addMcpServer({
            name: item.name,
            transport: item.transport,
            target: item.target,
            enabled: true,
            sharedAcrossProviders: true,
            localPort: item.target.toLowerCase().includes("blender") ? 9876 : undefined,
          });
          addedCount++;
        }
      }
      if (addedCount > 0) {
        showToast(`Imported ${addedCount} MCP ${addedCount === 1 ? "server" : "servers"} from PC`);
      } else if (found.length > 0) {
        showToast(`All ${found.length} detected MCP servers are already in ZetaCode`);
      } else {
        showToast(tx("No existing MCP configs found in Claude, Cursor, VS Code or Windsurf"));
      }
    } catch (err) {
      showToast(`Import failed: ${String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleTestServer = async (srv: McpServerConfig) => {
    setTestingId(srv.id);
    try {
      const res = await testMcpServerNative(srv.transport, srv.target, srv.localPort);
      if (!res) {
        // Browser preview fallback
        const simulated: McpTestResult = {
          ok: true,
          summary: srv.localPort
            ? `Preview mode · Run in Tauri to ping :${srv.localPort} & list tools`
            : "Preview mode · Run in Tauri desktop for live MCP handshake",
          tools: srv.name.toLowerCase().includes("blender")
            ? ["get_scene_info", "create_object", "modify_object", "execute_blender_code"]
            : ["list_resources", "call_tool"],
          bridgeReachable: srv.localPort ? false : null,
          stderr: null,
        };
        setTestResults((prev) => ({ ...prev, [srv.id]: simulated }));
        return;
      }
      setTestResults((prev) => ({ ...prev, [srv.id]: res }));
      showToast(`${srv.name}: ${res.summary}`);
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [srv.id]: {
          ok: false,
          summary: "Test failed",
          tools: [],
          bridgeReachable: null,
          stderr: String(err),
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const filteredPresets = MCP_PRESETS.filter(
    (p) =>
      !presetSearch.trim() ||
      p.name.toLowerCase().includes(presetSearch.toLowerCase()) ||
      p.tagline.toLowerCase().includes(presetSearch.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      {/* Calm Header matching ProvidersPanel */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{tx("MCP Servers")}</h1>
          <p className="text-xs text-muted mt-1">
            {tx("Configure once — ZetaDaemon shares them cleanly across Claude, Codex, OpenCode & Gemini.")}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleImportFromPc()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-edge bg-shell hover:bg-raised text-xs text-muted hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
          >
            {importing ? (
              <AsciiSignalBar width={16} height={7} tone="accent" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{tx("Import from PC")}</span>
          </button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setModalTab("presets");
              setPresetSearch("");
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tx("Add MCP")}</span>
          </Button>
        </div>
      </div>

      {/* Server List */}
      <div className="space-y-2.5">
        {mcpServers.map((srv) => {
          const isTesting = testingId === srv.id;
          const result = testResults[srv.id];
          return (
            <div
              key={srv.id}
              className="rounded-2xl border border-edge bg-card/65 hover:border-edge-strong transition-colors overflow-hidden"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center justify-center h-8 w-8 rounded-[8px] border border-edge bg-shell/85 text-muted shrink-0">
                    <McpIcon name={srv.name} target={srv.target} transport={srv.transport} />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full shrink-0",
                          srv.enabled ? "bg-success" : "bg-faint/40",
                        )}
                      />
                      <span className="text-[13.5px] font-medium text-ink truncate">
                        {srv.name}
                      </span>
                      <Badge variant="muted">
                        {srv.transport === "http" ? "HTTPS" : "stdio"}
                      </Badge>
                      {srv.localPort && (
                        <span className="font-mono text-[10px] text-faint">
                          :{srv.localPort}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-faint truncate">
                      {srv.target}
                    </div>
                    {srv.guideNote && !result && (
                      <div className="text-[11px] text-muted/80 truncate">
                        {srv.guideNote}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => void handleTestServer(srv)}
                    title={tx("Run live MCP handshake & inspect tools")}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-edge bg-shell hover:bg-raised text-[11.5px] text-muted hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isTesting ? (
                      <AsciiSignalBar width={16} height={7} tone="accent" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    <span>{isTesting ? "Testing" : "Test"}</span>
                  </button>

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
                    title={tx("Remove MCP server")}
                    className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-danger hover:bg-raised transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Live Test Diagnostics & Discovered Tools */}
              {result && (
                <div className="px-4 py-2.5 border-t border-edge/60 bg-shell/45 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5">
                      {result.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-danger shrink-0" />
                      )}
                      <span className={result.ok ? "text-ink/90" : "text-danger"}>
                        {result.summary}
                      </span>
                    </span>

                    {result.bridgeReachable !== null && (
                      <span
                        className={cn(
                          "font-mono text-[10px] px-1.5 py-0.5 rounded border",
                          result.bridgeReachable
                            ? "bg-success-soft/40 border-success/30 text-success"
                            : "bg-warning-soft/40 border-warning/30 text-warning",
                        )}
                      >
                        {result.bridgeReachable
                          ? `App bridge :${srv.localPort} online`
                          : `Open app bridge on :${srv.localPort}`}
                      </span>
                    )}
                  </div>

                  {result.tools.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <Wrench className="h-3 w-3 text-faint mr-0.5 shrink-0" />
                      {result.tools.slice(0, 12).map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 rounded bg-raised font-mono text-[10px] text-muted"
                        >
                          {t}
                        </span>
                      ))}
                      {result.tools.length > 12 && (
                        <span className="font-mono text-[10px] text-faint">
                          +{result.tools.length - 12} more
                        </span>
                      )}
                    </div>
                  )}

                  {result.stderr && (
                    <pre className="p-2 rounded-lg border border-edge bg-terminal font-mono text-[10.5px] text-muted whitespace-pre-wrap break-all">
                      {result.stderr}
                    </pre>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add MCP Modal (1-Click Presets + Custom) */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} ariaLabel={tx("Add MCP server")}>
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-edge">
          <div className="text-sm font-semibold text-ink">{tx("Add MCP Server")}</div>
          <Button variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="px-4 pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-shell border border-edge">
            <button
              type="button"
              onClick={() => setModalTab("presets")}
              className={cn(
                "h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                modalTab === "presets"
                  ? "bg-raised-hover text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              1-Click Presets
            </button>
            <button
              type="button"
              onClick={() => setModalTab("custom")}
              className={cn(
                "h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                modalTab === "custom"
                  ? "bg-raised-hover text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              {tx("Custom Server")}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {modalTab === "presets" ? (
            <>
              <Input
                autoFocus
                value={presetSearch}
                onChange={(e) => setPresetSearch(e.target.value)}
                placeholder={tx("Search Blender, GitHub, Playwright, Postgres…")}
                leadingIcon={<Search className="h-3.5 w-3.5" />}
                className="bg-shell/70"
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-edge/60 rounded-xl border border-edge bg-shell/40">
                {filteredPresets.map((preset) => {
                  const alreadyAdded = mcpServers.some(
                    (m) => m.name.toLowerCase() === preset.name.toLowerCase(),
                  );
                  return (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-raised/40 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center h-7 w-7 rounded-[7px] border border-edge bg-card text-muted shrink-0">
                          <McpIcon
                            name={preset.name}
                            target={preset.target}
                            transport={preset.transport}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-ink truncate">
                              {preset.name}
                            </span>
                            <span className="font-mono text-[9.5px] text-faint">
                              {preset.transport === "http" ? "HTTPS" : "stdio"}
                            </span>
                          </div>
                          <div className="text-[11px] text-faint truncate">
                            {preset.tagline}
                          </div>
                        </div>
                      </div>

                      {alreadyAdded ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-faint shrink-0 px-2">
                          <Check className="h-3 w-3 text-success" />
                          <span>{tx("Added")}</span>
                        </span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleAddPreset(preset)}
                        >
                          {tx("Add")}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tx("Name (e.g. Blender)")}
                />
                <div className="flex gap-1.5 sm:col-span-2">
                  <Button
                    variant={transport === "stdio" ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => setTransport("stdio")}
                    className="flex-1"
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    <span>{tx("Local stdio")}</span>
                  </Button>
                  <Button
                    variant={transport === "http" ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => setTransport("http")}
                    className="flex-1"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>{tx("Remote HTTPS")}</span>
                  </Button>
                </div>
              </div>

              <Input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={
                  transport === "http"
                    ? "https://mcp.example.com/sse"
                    : "uvx blender-mcp  or  npx -y @modelcontextprotocol/server-..."
                }
              />

              {transport === "stdio" && (
                <Input
                  value={localPort}
                  onChange={(e) => setLocalPort(e.target.value)}
                  placeholder={tx("Optional local app bridge port (e.g. 9876 for Blender)")}
                />
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="ghost" size="xs" onClick={() => setModalOpen(false)}>
                  {tx("Cancel")}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!name.trim() || !target.trim()}
                  onClick={handleAddCustom}
                >
                  {tx("Save MCP Server")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
