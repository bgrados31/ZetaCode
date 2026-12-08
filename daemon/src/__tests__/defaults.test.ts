import { describe, expect, it } from "bun:test";
import { BUILTIN_HARNESSES, isCliDefaultModel, resolveHarnessModel } from "../../../src/core/harnesses";
import { migrateSettings } from "../../../src/core/store/useSettingsStore";
import {
  buildTranscriptSegments,
  shortTarget,
  summarizeActivity,
  toolCategory,
} from "../../../src/features/chat/transcriptSegments";
import {
  classifyPastedText,
  linkAttachment,
  parseUserMessage,
  pasteAttachment,
  pathAttachment,
  serializePrompt,
} from "../../../src/features/chat/composerAttachments";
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

describe("chronological transcript segments", () => {
  it("interleaves prose and activity, nesting subagent steps", () => {
    const segs = buildTranscriptSegments([
      { id: "t0", type: "text", content: "Let me look." },
      { id: "c1", type: "tool", callId: "1", name: "Bash", summary: "ls", status: "success" },
      { id: "c2", type: "tool", callId: "2", name: "Grep", summary: "Grep", status: "success" },
      { id: "t1", type: "text", content: "Found it." },
      { id: "s", type: "tool", callId: "s", name: "Agent", summary: "Audit", status: "running", subagent: { agentType: "Explore", description: "Audit" } },
      { id: "c3", type: "tool", callId: "3", name: "Read", summary: "Read", status: "running", parentCallId: "s" },
    ]);
    expect(segs.map((s) => s.kind)).toEqual(["text", "activity", "text", "subagent"]);
    const act = segs[1];
    expect(act.kind === "activity" && act.tools.length).toBe(2);
    const sub = segs[3];
    expect(sub.kind === "subagent" && sub.steps.map((s) => s.id)).toEqual(["c3"]);
  });
});

describe("activity rail rows", () => {
  it("keeps rows chronological, dedupes Edit calls and summarises like Zeron", () => {
    const file = { id: "fc", path: "src/features/chat/Composer.tsx", kind: "modified" as const, additions: 3, deletions: 1, diff: "" };
    const [seg] = buildTranscriptSegments([
      { id: "e1", type: "tool", callId: "e1", name: "Edit", summary: "C:\\repo\\src\\features\\chat\\Composer.tsx", status: "success" },
      { id: "f1", type: "file_change", file },
      { id: "r1", type: "tool", callId: "r1", name: "Read", summary: "C:\\repo\\src\\features\\chat\\Composer.tsx", status: "success" },
      { id: "th", type: "reasoning", content: "Now swap the placeholder." },
      { id: "p1", type: "tool", callId: "p1", name: "PowerShell", summary: "bun test", status: "running" },
    ]);
    expect(seg.kind).toBe("activity");
    if (seg.kind !== "activity") return;
    expect(seg.items.map((i) => i.block.id)).toEqual(["f1", "r1", "th", "p1"]);
    expect(summarizeActivity(seg).map((p) => `${p.verb} ${p.count}`)).toEqual(["edited 1", "read 1", "ran 1"]);
    expect(shortTarget("C:\\repo\\src\\features\\chat\\Composer.tsx")).toBe("Composer.tsx");
    expect(toolCategory("mcp__zeron__list_chats")).toBe("tool");
  });
});

describe("composer attachments", () => {
  it("classifies pasted text", () => {
    expect(classifyPastedText("https://github.com/a/b")).toBe("link");
    expect(classifyPastedText("C:\\Users\\me\\shot.png")).toBe("path");
    expect(classifyPastedText('"C:\\My Files\\a b.txt"')).toBe("path");
    expect(classifyPastedText("/home/me/app/main.rs")).toBe("path");
    expect(classifyPastedText("x\n".repeat(40))).toBe("long");
    expect(classifyPastedText("fix the login bug")).toBe("plain");
  });

  it("round-trips every attachment kind without losing a character", () => {
    const pasted = "line 1\n  </not-a-close> `code` \"quotes\"\n\nlast line";
    const atts = [
      pasteAttachment(pasted, 1),
      pathAttachment("C:\\shots\\paste-1.png"),
      pathAttachment("C:\\repo\\src\\main.ts"),
      linkAttachment("https://example.org/docs?a=1"),
    ];
    const prompt = serializePrompt("Please check this", atts);
    const parsed = parseUserMessage(prompt);
    expect(parsed.body).toBe("Please check this");
    expect(parsed.attachments.map((a) => a.kind)).toEqual(["paste", "image", "file", "link"]);
    const paste = parsed.attachments[0];
    expect(paste.kind === "paste" && paste.content).toBe(pasted);
    const img = parsed.attachments[1];
    expect(img.kind === "image" && img.path).toBe("C:\\shots\\paste-1.png");
  });

  it("leaves ordinary messages untouched", () => {
    expect(parseUserMessage("just text\n- a list item")).toEqual({ body: "just text\n- a list item", attachments: [] });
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
