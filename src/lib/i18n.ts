import { useSettingsStore, type AppLanguage } from "../core/store/useSettingsStore";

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
};

const DICTIONARIES: Record<AppLanguage, Record<TranslationKey, string>> = {
  en: EN,
  es: ES,
};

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
