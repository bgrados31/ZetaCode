/**
 * Composer attachments and their wire format.
 *
 * Everything is serialised into the prompt as plain text agents already understand (pasted text
 * inline and verbatim, images/files as local paths to open, links as URLs), so no provider needs
 * special support. The same format is parsed back when rendering the user's message, which turns
 * those sections into clickable chips instead of a wall of text.
 */

export type ComposerAttachment =
  | { id: string; kind: "image"; name: string; path: string; previewUrl?: string }
  | { id: string; kind: "file"; name: string; path: string }
  | { id: string; kind: "link"; name: string; url: string }
  | { id: string; kind: "paste"; name: string; content: string; lines: number };

/** Pastes longer than this become a chip instead of flooding the composer. */
export const LONG_PASTE_CHARS = 1500;
export const LONG_PASTE_LINES = 25;

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
const URL_RE = /^https?:\/\/[^\s<>"]+$/i;
const WIN_ABS_RE = /^[A-Za-z]:[\\/]/;
const UNC_RE = /^\\\\[^\\]+\\/;
const POSIX_ABS_RE = /^(~\/|\/)[^\s]*[^\s/]$/;

export const IMAGES_HEADER = "Attached images (local files — open them to view):";
export const FILES_HEADER = "Attached files (local paths):";
export const LINKS_HEADER = "Attached links:";
const PASTE_OPEN_RE = /<pasted_text name="([^"]*)" lines="(\d+)">\n/;
const PASTE_CLOSE = "\n</pasted_text>";

let seq = 0;
export function attachmentId(): string {
  seq += 1;
  return `att-${Date.now().toString(36)}-${seq}`;
}

export function basename(path: string): string {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function isImagePath(path: string): boolean {
  return IMAGE_EXT_RE.test(path);
}

export function countLines(text: string): number {
  return text.split(/\r\n|\r|\n/).length;
}

/** Decides what a pasted plain-text clipboard should become. */
export function classifyPastedText(raw: string): "link" | "path" | "long" | "plain" {
  const text = raw.trim();
  if (!text) return "plain";
  const singleLine = !/[\r\n]/.test(text);
  if (singleLine && URL_RE.test(text)) return "link";
  const unquoted = text.replace(/^"(.*)"$/, "$1");
  if (singleLine && (WIN_ABS_RE.test(unquoted) || UNC_RE.test(unquoted) || POSIX_ABS_RE.test(unquoted))) {
    return "path";
  }
  if (text.length > LONG_PASTE_CHARS || countLines(text) > LONG_PASTE_LINES) return "long";
  return "plain";
}

export function pathAttachment(rawPath: string): ComposerAttachment {
  const path = rawPath.trim().replace(/^"(.*)"$/, "$1");
  const name = basename(path);
  return isImagePath(path)
    ? { id: attachmentId(), kind: "image", name, path }
    : { id: attachmentId(), kind: "file", name, path };
}

export function linkAttachment(url: string): ComposerAttachment {
  const clean = url.trim();
  let name = clean;
  try {
    const u = new URL(clean);
    name = `${u.hostname}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    // keep the raw text as the label
  }
  return { id: attachmentId(), kind: "link", name, url: clean };
}

export function pasteAttachment(content: string, index: number): ComposerAttachment {
  return {
    id: attachmentId(),
    kind: "paste",
    name: `Pasted text ${index}`,
    content,
    lines: countLines(content),
  };
}

/** Builds the final prompt: pasted text first (verbatim), then the user's words, then references. */
export function serializePrompt(body: string, attachments: ComposerAttachment[]): string {
  const pastes = attachments
    .filter((a): a is Extract<ComposerAttachment, { kind: "paste" }> => a.kind === "paste")
    .map((a) => `<pasted_text name="${a.name.replace(/"/g, "'")}" lines="${a.lines}">\n${a.content}${PASTE_CLOSE}`);
  const list = (header: string, items: string[]) => (items.length ? `${header}\n${items.map((i) => `- ${i}`).join("\n")}` : "");
  const refs = [
    list(IMAGES_HEADER, attachments.flatMap((a) => (a.kind === "image" ? [a.path] : []))),
    list(FILES_HEADER, attachments.flatMap((a) => (a.kind === "file" ? [a.path] : []))),
    list(LINKS_HEADER, attachments.flatMap((a) => (a.kind === "link" ? [a.url] : []))),
  ].filter(Boolean);
  return [...pastes, body.trim(), ...refs].filter(Boolean).join("\n\n");
}

export interface ParsedUserMessage {
  body: string;
  attachments: ComposerAttachment[];
}

/** Inverse of `serializePrompt`, used to render sent messages as chips. Unknown text stays in the body. */
export function parseUserMessage(text: string): ParsedUserMessage {
  const attachments: ComposerAttachment[] = [];
  let rest = text;

  // Leading <pasted_text> blocks, extracted verbatim
  for (;;) {
    const trimmed = rest.replace(/^\s+/, "");
    const open = trimmed.match(PASTE_OPEN_RE);
    if (!open || open.index !== 0) break;
    const start = open[0].length;
    const end = trimmed.indexOf(PASTE_CLOSE, start);
    if (end < 0) break;
    const content = trimmed.slice(start, end);
    attachments.push({ id: `p-${attachments.length}`, kind: "paste", name: open[1], content, lines: Number(open[2]) || countLines(content) });
    rest = trimmed.slice(end + PASTE_CLOSE.length);
  }

  // Trailing reference lists
  const sections: Array<[string, (item: string) => ComposerAttachment]> = [
    [IMAGES_HEADER, (p) => ({ id: `i-${p}`, kind: "image", name: basename(p), path: p })],
    [FILES_HEADER, (p) => ({ id: `f-${p}`, kind: "file", name: basename(p), path: p })],
    [LINKS_HEADER, (u) => ({ ...linkAttachment(u), id: `l-${u}` })],
  ];
  const refs: ComposerAttachment[] = [];
  for (const [header, make] of sections) {
    const idx = rest.lastIndexOf(`\n${header}\n`);
    const at = idx >= 0 ? idx + 1 : rest.startsWith(`${header}\n`) ? 0 : -1;
    if (at < 0) continue;
    const after = rest.slice(at + header.length + 1);
    const lines = after.split("\n");
    const items: string[] = [];
    let consumed = 0;
    for (const line of lines) {
      if (!line.startsWith("- ")) break;
      items.push(line.slice(2).trim());
      consumed += line.length + 1;
    }
    if (!items.length) continue;
    refs.push(...items.map(make));
    rest = rest.slice(0, at) + after.slice(consumed);
  }
  attachments.push(...refs);
  return { body: rest.trim(), attachments };
}
