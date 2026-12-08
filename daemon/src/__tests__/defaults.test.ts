import { describe, expect, it } from "bun:test";
import { BUILTIN_HARNESSES, isCliDefaultModel, resolveHarnessModel } from "../../../src/core/harnesses";
import { migrateSettings } from "../../../src/core/store/useSettingsStore";
import { explicitModel, PROVIDER_SPECS } from "../drivers/providerSpecs";

const claude = BUILTIN_HARNESSES.find((h) => h.id === "claude-code");

describe("harness catalogue", () => {
  it("every harness offers its own default model", () => {
    for (const h of BUILTIN_HARNESSES) {
      expect(h.models.some((m) => m.id === h.defaultModel)).toBe(true);
    }
  });

  it("maps invented model ids from older builds to the harness default", () => {
    expect(resolveHarnessModel(claude, "claude-opus-4.6")).toBe("default");
    expect(resolveHarnessModel(claude, "opus")).toBe("opus");
    expect(resolveHarnessModel(undefined, "custom-x")).toBe("custom-x");
  });

  it("treats default/auto/empty as the CLI's own model", () => {
    expect(isCliDefaultModel("default")).toBe(true);
    expect(isCliDefaultModel("auto")).toBe(true);
    expect(isCliDefaultModel("")).toBe(true);
    expect(isCliDefaultModel("sonnet")).toBe(false);
  });
});

describe("provider CLI args", () => {
  const base = { bin: "x", userPrompt: "hi", stableSystemAppend: "" };

  it("omits --model when the CLI default is selected", () => {
    expect(explicitModel("default")).toBeNull();
    const claudeArgs = PROVIDER_SPECS["claude-code"].headless({ ...base, model: "default" });
    expect(claudeArgs).not.toContain("--model");
    const opencodeArgs = PROVIDER_SPECS.opencode.headless({ ...base, model: "default" });
    expect(opencodeArgs).not.toContain("-m");
  });

  it("passes an explicit model through", () => {
    const claudeArgs = PROVIDER_SPECS["claude-code"].headless({ ...base, model: "opus" });
    expect(claudeArgs.join(" ")).toContain("--model opus");
    const codexArgs = PROVIDER_SPECS.codex.headless({ ...base, model: "gpt-x" });
    expect(codexArgs.join(" ")).toContain("-m gpt-x");
  });
});

describe("settings migration v0 → v1", () => {
  it("turns off MCP servers that early builds enabled without asking", () => {
    const migrated = migrateSettings(
      {
        subqAnalyzeEnabled: true,
        mcpServers: [
          { id: "mcp-filesystem", enabled: true },
          { id: "mcp-github", enabled: true },
          { id: "mcp-user-1", enabled: true },
        ],
      },
      0,
    ) as { subqAnalyzeEnabled: boolean; mcpServers: { id: string; enabled: boolean }[] };
    expect(migrated.subqAnalyzeEnabled).toBe(false);
    expect(migrated.mcpServers.map((m) => m.enabled)).toEqual([false, false, true]);
  });

  it("leaves current-version state untouched", () => {
    const state = { subqAnalyzeEnabled: true, mcpServers: [{ id: "mcp-github", enabled: true }] };
    expect(migrateSettings(state, 1)).toEqual(state);
  });
});
