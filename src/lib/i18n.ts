import { useSettingsStore, type AppLanguage } from "../core/store/useSettingsStore";
import { ES_TEXT } from "./i18n-es-text";

const EN = {
  // Navigation & Settings
  "nav.backToChats": "Back to chats",
  "nav.searchSettings": "Search settings",
  "nav.general": "General",
  "nav.appearance": "Appearance",
  "nav.notifications": "Notifications",
  "nav.shortcuts": "Shortcuts",
  "nav.workspace": "Workspace",
  "nav.projects": "Projects",
  "nav.editorGit": "Editor & Git",
  "nav.terminal": "Terminal / Shell",
  "nav.archived": "Archived",
  "nav.agents": "Agents",
  "nav.providers": "Providers",
  "nav.connections": "Connections",
  "connections.title": "Connections",
  "connections.subtitle": "Accounts ZetaCode uses through official CLIs. Credentials stay in each tool's own secure store.",
  "connections.gh.desc": "Clone, import repos, PRs and issues via GitHub CLI (gh).",
  "connections.gh.active": "Active",
  "connections.gh.use": "Use",
  "connections.gh.signOut": "Sign out",
  "connections.gh.signedOut": "Signed out of GitHub",
  "connections.gh.none": "No GitHub accounts signed in yet.",
  "connections.gh.add": "Add GitHub account",
  "connections.gh.notInstalled": "GitHub CLI (gh) isn't installed. Add an account to download it.",
  "connections.gh.installHint": "Install GitHub CLI (gh), then refresh",
  "connections.gh.loginHint": "Finish signing in to GitHub, then refresh",
  "connections.git.title": "Git identity",
  "connections.git.desc": "Author name and email for commits made by you and your agents (git config --global).",
  "connections.git.name": "Full name",
  "connections.git.save": "Save identity",
  "connections.git.saved": "Git identity saved",
  "nav.mcp": "MCP Servers",
  "nav.remote": "Remote / iOS",
  "nav.system": "System",
  "nav.about": "About & Data",

  // Settings General
  "settings.general.title": "General",
  "settings.general.subtitle": "Language, desktop behavior, local daemon lifecycle, and audio feedback.",
  "settings.language.label": "Language",
  "settings.language.desc": "Switch ZetaCode interface between English and Spanish instantly.",
  "settings.subq.label": "Enable /analyze (SubQ Savant repo indexing)",
  "settings.subq.desc": "Optional 1-click repository audit command to index large codebases without bloating your main chat context.",

  // Settings Projects
  "settings.projects.title": "Projects",
  "settings.projects.subtitle": "The folders your sessions work in on this device.",
  "settings.projects.find": "Find a project",
  "settings.projects.add": "Add project",
  "settings.projects.thisDevice": "This device",
  "settings.projects.newChat": "New chat",
  "settings.projects.rename": "Rename",
  "settings.projects.changeIcon": "Change icon…",
  "settings.projects.showExplorer": "Show in Explorer",
  "settings.projects.remove": "Remove…",

  // Settings Notifications & Archived
  "settings.notifications.title": "Notifications",
  "settings.notifications.subtitle": "Native OS alerts and audio cues when agents finish turns or request approval.",
  "settings.archived.title": "Archived Chats",
  "settings.archived.subtitle": "Restore archived sessions back to your sidebar or delete them permanently.",
  "settings.archived.restore": "Restore",

  // Chat Workspace
  "chat.subtitle": "Local-first multi-agent workspace with compact delta handoff.",
  "chat.jumpLatest": "Jump to latest",
  "chat.subqTip": "Tip: Use /analyze with SubQ Savant to index large repos without filling this chat's context.",
  "chat.runAnalyze": "Run /analyze",
  "chat.compactBtn": "Compact (0 tokens)",
  "chat.compacting": "Compacting…",

  // Composer
  "composer.placeholder": "Ask anything, / for commands, @ to mention…",
  "composer.placeholderWorking": "Type a follow-up to queue while agent works…",

  // Selection Action Bar
  "selection.mention": "Mention",
  "selection.attach": "Attach",

  // Updates Popover
  "updates.title": "Updates",
  "updates.check": "Check",
  "updates.checking": "Checking…",
  "updates.upToDate": "Up to date",
  "updates.isReady": "is ready",
  "updates.update": "Update",
  "updates.updating": "Updating…",
  "updates.installedProviders": "Installed Providers",

  // Setup Wizard
  "setup.title": "Welcome to ZetaCode",
  "setup.step": "Step",
  "setup.of": "of",
  "setup.skip": "Skip setup",
  "setup.back": "Back",
  "setup.next": "Next",
  "setup.finish": "Finish",
  "setup.open": "Open",
  "setup.rerun": "Run setup wizard again",
  "setup.rerunDesc": "Re-open the first-run wizard to change language, providers, or import GitHub repos.",
  "setup.env.title": "Language & environment",
  "setup.env.desc": "Pick your language, theme, and the editor ZetaCode opens files in.",
  "setup.env.theme": "Theme",
  "setup.env.editor": "Default editor",
  "setup.providers.title": "Detected agent CLIs",
  "setup.providers.desc": "ZetaCode uses each provider's official CLI and login. Nothing leaves your PC.",
  "setup.providers.none": "No agent CLIs found yet. You can install them later in Settings → Providers.",
  "setup.providers.desktopOnly": "Provider detection is available in the desktop app.",
  "setup.github.title": "Connect GitHub & import repos",
  "setup.github.desc": "Select the repositories you want to clone and open as projects.",
  "setup.github.connect": "Connect GitHub",
  "setup.github.refresh": "Refresh",
  "setup.github.notConnected": "GitHub CLI (gh) isn't signed in. Connect now or continue without GitHub.",
  "setup.github.search": "Search your repositories…",
  "setup.github.cloneInto": "Clone into folder (optional)",
  "setup.github.import": "Import selected",
  "setup.github.importing": "Importing…",
  "setup.welcome.title": "Welcome to ZetaCode",
  "setup.welcome.desc": "A local-first workspace to run, switch and supervise coding agents. Let's set it up in under a minute.",
  "setup.welcome.local": "Local-first & private",
  "setup.welcome.localDesc": "No cloud account. Your code, chats and logins stay on this PC.",
  "setup.welcome.multi": "Every agent, one thread",
  "setup.welcome.multiDesc": "Switch between Claude, Codex, Gemini, OpenCode and more mid-conversation.",
  "setup.welcome.git": "Git-native",
  "setup.welcome.gitDesc": "Diffs, worktrees and checkpoints for every change an agent makes.",
  "setup.ready.title": "You're all set",
  "setup.ready.desc": "ZetaCode is ready. You can change any of this later in Settings.",
  "setup.ready.providers": "agent CLIs detected",
  "setup.ready.projects": "projects imported",
  "setup.ready.quickChat": "Quick Chats work without opening a project",
  "setup.ready.open": "Open ZetaCode",
} as const;

export type TranslationKey = keyof typeof EN;

const ES: Record<TranslationKey, string> = {
  // Navigation & Settings
  "nav.backToChats": "Volver a chats",
  "nav.searchSettings": "Buscar ajustes",
  "nav.general": "General",
  "nav.appearance": "Apariencia",
  "nav.notifications": "Notificaciones",
  "nav.shortcuts": "Atajos",
  "nav.workspace": "Espacio de trabajo",
  "nav.projects": "Proyectos",
  "nav.editorGit": "Editor y Git",
  "nav.terminal": "Terminal / Shell",
  "nav.archived": "Archivados",
  "nav.agents": "Agentes",
  "nav.providers": "Proveedores",
  "nav.connections": "Conexiones",
  "connections.title": "Conexiones",
  "connections.subtitle": "Cuentas que ZetaCode usa a través de CLIs oficiales. Las credenciales se quedan en el almacén seguro de cada herramienta.",
  "connections.gh.desc": "Clona, importa repos, PRs e issues con GitHub CLI (gh).",
  "connections.gh.active": "Activa",
  "connections.gh.use": "Usar",
  "connections.gh.signOut": "Cerrar sesión",
  "connections.gh.signedOut": "Sesión de GitHub cerrada",
  "connections.gh.none": "Aún no hay cuentas de GitHub conectadas.",
  "connections.gh.add": "Agregar cuenta de GitHub",
  "connections.gh.notInstalled": "GitHub CLI (gh) no está instalado. Agrega una cuenta para descargarlo.",
  "connections.gh.installHint": "Instala GitHub CLI (gh) y luego actualiza",
  "connections.gh.loginHint": "Termina de iniciar sesión en GitHub y luego actualiza",
  "connections.git.title": "Identidad de Git",
  "connections.git.desc": "Nombre y email de autor para los commits tuyos y de tus agentes (git config --global).",
  "connections.git.name": "Nombre completo",
  "connections.git.save": "Guardar identidad",
  "connections.git.saved": "Identidad de Git guardada",
  "nav.mcp": "Servidores MCP",
  "nav.remote": "Remoto / iOS",
  "nav.system": "Sistema",
  "nav.about": "Acerca de y datos",

  // Settings General
  "settings.general.title": "General",
  "settings.general.subtitle": "Idioma, comportamiento de escritorio, daemon local y sonido.",
  "settings.language.label": "Idioma",
  "settings.language.desc": "Cambia la interfaz de ZetaCode entre Inglés y Español al instante.",
  "settings.subq.label": "Activar /analyze (indexado de repos con SubQ Savant)",
  "settings.subq.desc": "Comando opcional en 1 clic para auditar repositorios grandes sin llenar el contexto del chat principal.",

  // Settings Projects
  "settings.projects.title": "Proyectos",
  "settings.projects.subtitle": "Las carpetas donde trabajan tus sesiones en este dispositivo.",
  "settings.projects.find": "Buscar proyecto",
  "settings.projects.add": "Agregar proyecto",
  "settings.projects.thisDevice": "Este dispositivo",
  "settings.projects.newChat": "Nuevo chat",
  "settings.projects.rename": "Renombrar",
  "settings.projects.changeIcon": "Cambiar icono…",
  "settings.projects.showExplorer": "Mostrar en Explorador",
  "settings.projects.remove": "Quitar…",

  // Settings Notifications & Archived
  "settings.notifications.title": "Notificaciones",
  "settings.notifications.subtitle": "Alertas nativas del SO y señales de audio cuando los agentes terminan o piden aprobación.",
  "settings.archived.title": "Chats archivados",
  "settings.archived.subtitle": "Restaura sesiones archivadas a tu barra lateral o elimínalas permanentemente.",
  "settings.archived.restore": "Restaurar",

  // Chat Workspace
  "chat.subtitle": "Entorno multi-agente local-first con handoff compacto por deltas.",
  "chat.jumpLatest": "Ir al final",
  "chat.subqTip": "Consejo: Usa /analyze con SubQ Savant para indexar repos grandes sin llenar el contexto de este chat.",
  "chat.runAnalyze": "Ejecutar /analyze",
  "chat.compactBtn": "Compactar (0 tokens)",
  "chat.compacting": "Compactando…",

  // Composer
  "composer.placeholder": "Pregunta algo, / para comandos, @ para mencionar…",
  "composer.placeholderWorking": "Escribe un seguimiento para encolar mientras trabaja el agente…",

  // Selection Action Bar
  "selection.mention": "Mencionar",
  "selection.attach": "Adjuntar",

  // Updates Popover
  "updates.title": "Actualizaciones",
  "updates.check": "Revisar",
  "updates.checking": "Revisando…",
  "updates.upToDate": "Actualizado",
  "updates.isReady": "está disponible",
  "updates.update": "Actualizar",
  "updates.updating": "Actualizando…",
  "updates.installedProviders": "Proveedores instalados",

  // Setup Wizard
  "setup.title": "Bienvenido a ZetaCode",
  "setup.step": "Paso",
  "setup.of": "de",
  "setup.skip": "Omitir",
  "setup.back": "Atrás",
  "setup.next": "Siguiente",
  "setup.finish": "Terminar",
  "setup.open": "Abrir",
  "setup.rerun": "Ejecutar el asistente de configuración",
  "setup.rerunDesc": "Vuelve a abrir el asistente inicial para cambiar idioma, proveedores o importar repos de GitHub.",
  "setup.env.title": "Idioma y entorno",
  "setup.env.desc": "Elige tu idioma, tema y el editor donde ZetaCode abre los archivos.",
  "setup.env.theme": "Tema",
  "setup.env.editor": "Editor por defecto",
  "setup.providers.title": "CLIs de agentes detectados",
  "setup.providers.desc": "ZetaCode usa el CLI y login oficial de cada proveedor. Nada sale de tu PC.",
  "setup.providers.none": "Aún no se encontraron CLIs de agentes. Puedes instalarlos luego en Ajustes → Proveedores.",
  "setup.providers.desktopOnly": "La detección de proveedores está disponible en la app de escritorio.",
  "setup.github.title": "Conecta GitHub e importa repos",
  "setup.github.desc": "Selecciona los repositorios que quieres clonar y abrir como proyectos.",
  "setup.github.connect": "Conectar GitHub",
  "setup.github.refresh": "Actualizar",
  "setup.github.notConnected": "GitHub CLI (gh) no tiene sesión iniciada. Conéctalo ahora o continúa sin GitHub.",
  "setup.github.search": "Buscar en tus repositorios…",
  "setup.github.cloneInto": "Clonar en carpeta (opcional)",
  "setup.github.import": "Importar seleccionados",
  "setup.github.importing": "Importando…",
  "setup.welcome.title": "Bienvenido a ZetaCode",
  "setup.welcome.desc": "Un entorno local-first para ejecutar, alternar y supervisar agentes de código. Configurémoslo en menos de un minuto.",
  "setup.welcome.local": "Local y privado",
  "setup.welcome.localDesc": "Sin cuenta en la nube. Tu código, chats y sesiones se quedan en esta PC.",
  "setup.welcome.multi": "Todos los agentes, un hilo",
  "setup.welcome.multiDesc": "Cambia entre Claude, Codex, Gemini, OpenCode y más a mitad de la conversación.",
  "setup.welcome.git": "Nativo de Git",
  "setup.welcome.gitDesc": "Diffs, worktrees y checkpoints de cada cambio que hace un agente.",
  "setup.ready.title": "Todo listo",
  "setup.ready.desc": "ZetaCode está listo. Puedes cambiar todo esto luego en Ajustes.",
  "setup.ready.providers": "CLIs de agentes detectados",
  "setup.ready.projects": "proyectos importados",
  "setup.ready.quickChat": "Los Quick Chats funcionan sin abrir un proyecto",
  "setup.ready.open": "Abrir ZetaCode",
};

const DICTIONARIES: Record<AppLanguage, Record<TranslationKey, string>> = {
  en: EN,
  es: ES,
};

/**
 * Translates long-form English copy via the `ES_TEXT` catalogue. Not a hook: it reads the
 * current language at render time, so it must only be called while rendering components that
 * re-render on language change (Settings does, because `SettingsView` subscribes via `useT`).
 */
export function tx(en: string): string {
  return useSettingsStore.getState().language === "es" ? (ES_TEXT[en] ?? en) : en;
}

export function translate(lang: AppLanguage, key: TranslationKey): string {
  return DICTIONARIES[lang]?.[key] ?? EN[key];
}

/**
 * Atomic i18n hook: subscribes only to `language` so switching EN <-> ES updates UI instantly.
 */
export function useT() {
  const language = useSettingsStore((s) => s.language);
  return (key: TranslationKey) => translate(language, key);
}
