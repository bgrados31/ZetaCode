import { useCallback, useEffect, useState } from "react";
import { AtSign, Paperclip } from "lucide-react";
import { useZetaStore, type ComposerSnippet } from "../../core/store/useZetaStore";
import { useT } from "../../lib/i18n";

interface ActiveSelectionState {
  text: string;
  x: number;
  y: number;
  sourceKind: ComposerSnippet["sourceKind"];
  sourcePath?: string;
  lineStart?: number;
  lineEnd?: number;
}

function getElementFromNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE
    ? (node as HTMLElement)
    : node.parentElement;
}

function findLineNumber(node: Node | null): number | undefined {
  const el = getElementFromNode(node)?.closest("[data-line-number]");
  if (!el) return undefined;
  const raw = el.getAttribute("data-line-number");
  const num = raw ? Number(raw) : NaN;
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function isEditableElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  return Boolean(
    el.closest("input, textarea, [contenteditable='true'], [data-no-selection-bar='true']"),
  );
}

export function SelectionActionBar() {
  const t = useT();
  const activeView = useZetaStore((s) => s.activeView);
  const appendToComposerDraft = useZetaStore((s) => s.appendToComposerDraft);
  const addComposerSnippet = useZetaStore((s) => s.addComposerSnippet);
  const showToast = useZetaStore((s) => s.showToast);

  const [sel, setSel] = useState<ActiveSelectionState | null>(null);

  const computeSelection = useCallback(() => {
    if (activeView !== "chat") {
      setSel(null);
      return;
    }

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setSel(null);
      return;
    }

    const text = selection.toString().trim();
    if (text.length < 3) {
      setSel(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const startEl = getElementFromNode(range.startContainer);
    const endEl = getElementFromNode(range.endContainer);

    if (isEditableElement(startEl) || isEditableElement(endEl)) {
      setSel(null);
      return;
    }

    const sourceContainer = startEl?.closest("[data-selection-source]") as HTMLElement | null;
    if (!sourceContainer) {
      setSel(null);
      return;
    }

    const rawSource = sourceContainer.getAttribute("data-selection-source") ?? "";
    let sourceKind: ComposerSnippet["sourceKind"] = "chat";
    let sourcePath: string | undefined;

    if (rawSource.startsWith("file:")) {
      sourceKind = "file";
      sourcePath = rawSource.slice(5);
    } else if (rawSource.startsWith("diff:")) {
      sourceKind = "diff";
      sourcePath = rawSource.slice(5);
    } else if (rawSource === "terminal") {
      sourceKind = "terminal";
    } else {
      sourceKind = "chat";
    }

    const l1 = findLineNumber(range.startContainer);
    const l2 = findLineNumber(range.endContainer);
    let lineStart: number | undefined;
    let lineEnd: number | undefined;
    if (l1 !== undefined && l2 !== undefined) {
      lineStart = Math.min(l1, l2);
      lineEnd = Math.max(l1, l2);
    } else if (l1 !== undefined || l2 !== undefined) {
      lineStart = l1 ?? l2;
      lineEnd = lineStart;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSel(null);
      return;
    }

    const pillHalfWidth = 88;
    const clampedX = Math.min(
      Math.max(rect.left + rect.width / 2, pillHalfWidth + 12),
      window.innerWidth - pillHalfWidth - 12,
    );
    const preferBelow = rect.bottom + 46 < window.innerHeight - 84;
    const clampedY = preferBelow
      ? rect.bottom + 8
      : Math.max(48, rect.top - 42);

    setSel({
      text: text.slice(0, 6000),
      x: clampedX,
      y: clampedY,
      sourceKind,
      sourcePath,
      lineStart,
      lineEnd,
    });
  }, [activeView]);

  useEffect(() => {
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        computeSelection();
      }, 60);
    };
    const clearOnScroll = () => setSel(null);

    document.addEventListener("mouseup", schedule);
    document.addEventListener("keyup", schedule);
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("scroll", clearOnScroll, true);
    window.addEventListener("resize", clearOnScroll);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("mouseup", schedule);
      document.removeEventListener("keyup", schedule);
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("scroll", clearOnScroll, true);
      window.removeEventListener("resize", clearOnScroll);
    };
  }, [computeSelection]);

  if (!sel) return null;

  const formatLineSuffix = () => {
    if (!sel.lineStart) return "";
    if (sel.lineEnd && sel.lineEnd !== sel.lineStart) {
      return `#L${sel.lineStart}-L${sel.lineEnd}`;
    }
    return `#L${sel.lineStart}`;
  };

  const handleMention = () => {
    if ((sel.sourceKind === "file" || sel.sourceKind === "diff") && sel.sourcePath) {
      const ref = `@${sel.sourcePath}${formatLineSuffix()} `;
      appendToComposerDraft(ref);
      showToast(`Mentioned ${ref.trim()}`);
    } else {
      const quoted = sel.text
        .split(/\r?\n/)
        .slice(0, 6)
        .map((line) => `> ${line}`)
        .join("\n");
      appendToComposerDraft(`${quoted}\n\n`);
      showToast(
        sel.sourceKind === "terminal"
          ? "Quoted terminal selection in composer"
          : "Quoted selection in composer",
      );
    }
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  const handleAttach = () => {
    const lineCount = sel.text.split(/\r?\n/).length;
    let label: string;
    if ((sel.sourceKind === "file" || sel.sourceKind === "diff") && sel.sourcePath) {
      const base = sel.sourcePath.split("/").pop() ?? sel.sourcePath;
      label = `${sel.sourceKind === "diff" ? "Diff " : ""}${base}${formatLineSuffix()}`;
    } else if (sel.sourceKind === "terminal") {
      label = `Terminal (${lineCount} ${lineCount === 1 ? "line" : "lines"})`;
    } else {
      label = `Chat excerpt (${lineCount} ${lineCount === 1 ? "line" : "lines"})`;
    }

    addComposerSnippet({
      label,
      sourceKind: sel.sourceKind,
      content:
        sel.sourcePath
          ? `// ${sel.sourcePath}${formatLineSuffix()}\n${sel.text}`
          : sel.text,
    });
    showToast(`Attached ${label} to composer`);
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      style={{
        left: `${sel.x}px`,
        top: `${sel.y}px`,
        transform: "translateX(-50%)",
      }}
      className="fixed z-50 inline-flex items-center p-1 rounded-full border border-edge-strong bg-overlay/95 backdrop-blur-xl shadow-2xl animate-[deckReveal_140ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleMention}
        title="Insert reference or quote into chat composer"
        className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-medium text-ink hover:bg-raised-hover transition-colors cursor-pointer"
      >
        <AtSign className="h-3 w-3 text-accent" />
        <span>{t("selection.mention")}</span>
      </button>
      <span className="h-3.5 w-px bg-edge/80 mx-0.5" />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleAttach}
        title="Attach selected snippet as context chip in composer"
        className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-medium text-ink hover:bg-raised-hover transition-colors cursor-pointer"
      >
        <Paperclip className="h-3 w-3 text-accent" />
        <span>{t("selection.attach")}</span>
      </button>
    </div>
  );
}
