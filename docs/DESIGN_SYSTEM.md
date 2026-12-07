# ZetaCode — Design System & Theme Tokens

Inspired by Zeron's ultra-clean, calm, high-contrast minimal aesthetic, with full support for Dark Mode, Light Mode, and future custom themes.

## 1. Semantic Color Tokens

Components MUST use semantic Tailwind utilities mapped to these tokens — never raw hex values.

| Token | Role | Dark (Default) | Light |
|---|---|---|---|
| `--color-bg` | Main workspace background | `#060606` | `#ffffff` |
| `--color-shell` | Sidebar, titlebar, chrome | `#0d0d0d` | `#f3f3f5` |
| `--color-card` | Elevated panels, file cards, composer | `#0e0e0e` | `#ffffff` |
| `--color-raised` | Hover states, chips, active rows | `#1c1c20` / `#343438` | `#ededf0` |
| `--color-terminal` | Code blocks, terminal output | `#090909` | `#fafafa` |
| `--color-edge` | Subtle hairlines & dividers | `#1f1f24` | `#e4e4e7` |
| `--color-ink` | Primary text | `#e8e8ea` | `#303035` |
| `--color-muted` | Secondary text, labels | `#a9a9ae` | `#62626a` |
| `--color-faint` | Placeholders, timestamps, metadata | `#85858a` | `#797981` |
| `--color-accent` | Primary brand/focus accent | `#8b7cf6` | `#5b43e8` |
| `--color-success` | Added lines, completed status | `#34d399` | `#15803d` |
| `--color-warning` | Awaiting input, modified files | `#facc15` | `#a16207` |
| `--color-danger` | Deleted lines, errors, destructive | `#f87171` | `#dc2626` |

## 2. Responsive Layout Matrix

| Breakpoint | Width | Sidebar | Chat Workspace | Right Inspector (Diff/Files) |
|---|---|---|---|---|
| Mobile (default) | `360px – 639px` | Slide-over Drawer | 100% width, bottom composer | Full-screen sheet/modal |
| Tablet (`sm`/`md`) | `640px – 1023px` | Collapsible Drawer | Fluid full width | Slide-over panel |
| Desktop (`lg`/`xl`) | `1024px – 1535px` | Fixed/Resizable (`260px`) | Fluid, centered prose (`max-w-3xl`) | Toggleable split (`380px–460px`) |
| Ultrawide (`2xl+`) | `1536px – 4K` | Fixed/Resizable (`280px`) | Fluid, centered prose (`max-w-4xl`) | Persistent split (`480px–600px`) |

## 3. Settings UI Baseline (Inspired by Zeron)
ZetaCode's Settings panel will include clean sections from day 1:
- **Appearance:** Theme (Dark / Light / System), Accent override, Compact/Comfortable density, Font size & Mono font.
- **Agents & Providers:** Connected CLIs/APIs (Claude Code, Codex, OpenCode, SubQ), default model, reasoning level, Handoff compact budget.
- **Workspace & Editor:** Default external editor (VS Code, Cursor, Antigravity), auto-open diffs, Git worktree defaults.
- **Remote / Mobile:** Local server status, Tailscale address, T3 iOS pairing toggle.
- **Shortcuts:** Keyboard-first navigation (`Ctrl+K` command palette, `Ctrl+B` sidebar, `Ctrl+J` diff inspector, `Ctrl+N` new thread).
