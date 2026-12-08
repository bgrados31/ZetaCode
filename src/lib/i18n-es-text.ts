/**
 * Spanish catalogue for long-form UI copy (setting titles, descriptions, placeholders),
 * keyed by the English source text (gettext-style). Short, shared labels live in the typed
 * dictionaries in `i18n.ts`; this catalogue keeps the large Settings surfaces translatable
 * without hundreds of synthetic keys. Missing entries fall back to English.
 */
export const ES_TEXT: Readonly<Record<string, string>> = {
  "About & Local Data": "Acerca de y datos locales",
  "Accent colour": "Color de acento",
  "Account actions": "Acciones de la cuenta",
  "Active Backend Adapter": "Backend activo",
  Add: "Agregar",
  "Add Custom Provider": "Agregar proveedor personalizado",
  "Add MCP": "Agregar MCP",
  "Add MCP Server": "Agregar servidor MCP",
  "Add MCP server": "Agregar servidor MCP",
  "Add Provider": "Agregar proveedor",
  "Add provider": "Agregar proveedor",
  Added: "Agregado",
  "Agent settings": "Ajustes del agente",
  Appearance: "Apariencia",
  "Archived Chats": "Chats archivados",
  "Audio signal cues": "Señales de audio",
  "Auth / Pairing Bearer Token (optional for loopback)":
    "Token Bearer de autenticación / emparejamiento (opcional en loopback)",
  "Auto-open Diff Inspector on file click": "Abrir el inspector de diffs al hacer clic en un archivo",
  "Binary path": "Ruta del binario",
  "CLI Command": "Comando CLI",
  "CLI command": "Comando CLI",
  Cancel: "Cancelar",
  "Color scheme": "Esquema de color",
  "Color:": "Color:",
  "Colour palette, accent, New Chat backdrop, spacing density, and typography.":
    "Paleta de colores, acento, fondo de Nuevo chat, densidad y tipografía.",
  "Compact Handoff Budget": "Presupuesto del handoff compacto",
  "Configure integrated terminal visuals, reactive Matrix effects, and typography.":
    "Configura la apariencia de la terminal integrada, los efectos Matrix y la tipografía.",
  "Configure once — ZetaDaemon shares them cleanly across Claude, Codex, OpenCode & Gemini.":
    "Configúralos una vez: ZetaDaemon los comparte entre Claude, Codex, OpenCode y Gemini.",
  "Create isolated Git worktree per new thread": "Crear un worktree de Git aislado por cada hilo nuevo",
  "Custom Server": "Servidor personalizado",
  "Default external editor and Git worktree isolation per thread.":
    "Editor externo por defecto y aislamiento con worktrees de Git por hilo.",
  Density: "Densidad",
  "Detached Local ZetaDaemon (:3774)": "ZetaDaemon local independiente (:3774)",
  "Detected from System PATH": "Detectado en el PATH del sistema",
  "Display Name": "Nombre visible",
  Done: "Listo",
  "Editor & Git": "Editor y Git",
  "Email (auto-blurred)": "Email (se difumina automáticamente)",
  "Enable /analyze SubQ repo indexing": "Activar indexado de repos /analyze con SubQ",
  "Ensure running": "Asegurar que esté activo",
  "External Editor": "Editor externo",
  "Font size": "Tamaño de fuente",
  "Hide to Windows System Tray on Close": "Ocultar en la bandeja del sistema al cerrar",
  "Highlights the terminal prompt border while typing and pulses subtly on command completion.":
    "Resalta el borde del prompt al escribir y pulsa suavemente al terminar un comando.",
  "Icon:": "Icono:",
  "Import VS Code theme": "Importar tema de VS Code",
  "Import from PC": "Importar desde la PC",
  "In use": "En uso",
  "Interactive 60 FPS dot-matrix figure behind empty threads":
    "Figura interactiva de puntos a 60 FPS detrás de los hilos vacíos",
  "Keep PC awake while screen is off": "Mantener la PC activa con la pantalla apagada",
  "Keeps ZetaCode tucked in the taskbar tray so running agents never stop.":
    "Mantiene ZetaCode en la bandeja del sistema para que los agentes en curso no se detengan.",
  "Keeps agent sessions & SQLite event journal alive even when the window is closed.":
    "Mantiene vivas las sesiones de agentes y el journal SQLite aunque cierres la ventana.",
  "Keyboard-first navigation across ZetaCode.": "Navegación con teclado en todo ZetaCode.",
  "Label (e.g. Work, Alt #2)": "Etiqueta (ej. Trabajo, Alt #2)",
  "Lets your laptop display turn off while keeping CPU, Wi-Fi, remote access, and running agents alive.":
    "Deja que la pantalla se apague manteniendo activos la CPU, el Wi-Fi, el acceso remoto y los agentes.",
  "Live T3 Protocol v2 server connection & native T3 iOS companion pairing over Tailscale.":
    "Conexión en vivo con un servidor T3 Protocol v2 y emparejamiento con la app T3 de iOS por Tailscale.",
  Local: "Local",
  "Local Data Directory": "Carpeta de datos locales",
  "Local stdio": "stdio local",
  "Local-first storage paths, build metadata, and configuration reset.":
    "Rutas de almacenamiento local, información de la versión y restablecimiento de ajustes.",
  "MCP Servers": "Servidores MCP",
  "Matrix Animated Backdrop": "Fondo animado Matrix",
  "Mock (Demo)": "Mock (demo)",
  "Monospace font size inside the integrated shell.": "Tamaño de la fuente monoespaciada en la terminal integrada.",
  "Name (e.g. Blender)": "Nombre (ej. Blender)",
  "Native OS notifications": "Notificaciones nativas del sistema",
  "Native OS notifications (when window is unfocused)":
    "Notificaciones nativas del sistema (cuando la ventana no tiene el foco)",
  "Native subagents": "Subagentes nativos",
  "New Chat backdrop": "Fondo de Nuevo chat",
  "No custom themes imported yet. Click “Import VS Code theme” to add one.":
    "Aún no importaste temas. Haz clic en “Importar tema de VS Code” para agregar uno.",
  "Off delegates sub-tasks through ZetaCode side threads.":
    "Desactivado, las subtareas se delegan mediante hilos laterales de ZetaCode.",
  "Only ZetaCode's MCP servers": "Solo los servidores MCP de ZetaCode",
  "Open Data Folder": "Abrir carpeta de datos",
  "Opens the right inspector split view when clicking a File Change Card.":
    "Abre el inspector lateral al hacer clic en una tarjeta de cambios de archivo.",
  "Optional 1-click repository audit command to index large codebases without bloating your main chat context.":
    "Comando opcional en 1 clic para auditar repos grandes sin llenar el contexto del chat principal.",
  "Optional local app bridge port (e.g. 9876 for Blender)":
    "Puerto opcional del puente con la app local (ej. 9876 para Blender)",
  "Paste Bearer token or pairing secret": "Pega el token Bearer o el secreto de emparejamiento",
  "Prevents parallel agents from colliding on the same working tree.":
    "Evita que agentes en paralelo choquen en el mismo árbol de trabajo.",
  "Profile Isolation Env Variable (optional)": "Variable de entorno para aislar perfiles (opcional)",
  "Profile isolation": "Aislamiento de perfil",
  Providers: "Proveedores",
  "Reactive Matrix Input & Response Glow": "Brillo Matrix reactivo en entrada y respuesta",
  "Register any local CLI or ACP-compatible coding agent with automatic multi-account profile isolation.":
    "Registra cualquier CLI local o agente compatible con ACP, con aislamiento automático de perfiles por cuenta.",
  "Remote / Mobile": "Remoto / Móvil",
  "Remote HTTPS": "HTTPS remoto",
  "Remove MCP server": "Quitar servidor MCP",
  "Reset Settings": "Restablecer ajustes",
  "Reset to Defaults": "Restablecer valores por defecto",
  Restore: "Restaurar",
  "Restore archived sessions back to your sidebar or delete them permanently.":
    "Restaura sesiones archivadas a tu barra lateral o elimínalas para siempre.",
  "Restores theme, editor, backdrop, and MCP defaults without deleting your chats.":
    "Restaura tema, editor, fondo y MCP por defecto sin borrar tus chats.",
  "Run live MCP handshake & inspect tools": "Probar conexión MCP en vivo e inspeccionar herramientas",
  "Save MCP Server": "Guardar servidor MCP",
  "Save name": "Guardar nombre",
  "Search Blender, GitHub, Playwright, Postgres…": "Buscar Blender, GitHub, Playwright, Postgres…",
  "Search Claude, Codex, Antigravity, Cursor, Devin, Ollama…":
    "Buscar Claude, Codex, Antigravity, Cursor, Devin, Ollama…",
  "Search themes…": "Buscar temas…",
  "Send test": "Enviar prueba",
  "Sends a Windows/macOS/Linux toast when an agent finishes a turn or pauses for approval.":
    "Muestra una notificación del sistema cuando un agente termina un turno o espera aprobación.",
  Shortcuts: "Atajos",
  "Single phosphor accent for ZetaCode's default theme": "Acento fósforo único del tema por defecto de ZetaCode",
  "Structured context size transferred when switching agents in the same thread.":
    "Tamaño del contexto estructurado que se transfiere al cambiar de agente en el mismo hilo.",
  "Subtle 60fps ASCII Matrix grid rendered behind the terminal viewport.":
    "Sutil cuadrícula ASCII Matrix a 60 fps detrás de la terminal.",
  "Subtle harmonic audio cue on turn completion, approval requests, and provider handoff.":
    "Sutil señal de audio al terminar un turno, pedir aprobación o cambiar de proveedor.",
  "Subtle synthesized chimes on completion, approval gates, and provider handoff.":
    "Sonidos sutiles al terminar, al pedir aprobación y al cambiar de proveedor.",
  "T3 Protocol v2 iOS Compatibility Bridge": "Puente de compatibilidad T3 Protocol v2 para iOS",
  "T3 Server (iOS)": "Servidor T3 (iOS)",
  "T3 Server / Tailscale URL": "URL del servidor T3 / Tailscale",
  "Tactile Signal Sounds": "Sonidos de señal",
  "Terminal / Shell": "Terminal / Shell",
  "Terminal Font Size": "Tamaño de fuente de la terminal",
  "Test desktop notification": "Probar notificación de escritorio",
  "The coding agents on this PC, and the accounts they sign in with.":
    "Los agentes de código de esta PC y las cuentas con las que inician sesión.",
  "Uninstall managed": "Desinstalar versión gestionada",
  Use: "Usar",
  "Verify OS toast delivery right now.": "Comprueba ahora que las notificaciones del sistema llegan.",
  "ZetaDaemon (Local)": "ZetaDaemon (local)",
  "Finish signing in in the window that opened — ZetaCode will detect it automatically.":
    "Termina de iniciar sesión en la ventana que se abrió; ZetaCode lo detectará automáticamente.",
  "Sign in again": "Volver a iniciar sesión",
  "Copy profile directory": "Copiar carpeta del perfil",
  "Default login": "Sesión por defecto",
  "Sign in": "Iniciar sesión",
  "Sign in with another account": "Iniciar sesión con otra cuenta",
  "Accounts for this provider are managed inside its own app.":
    "Las cuentas de este proveedor se gestionan dentro de su propia app.",
  "Waiting for sign-in in your browser…": "Esperando el inicio de sesión en tu navegador…",
  "Not signed in": "Sin sesión iniciada",
  "Signed in": "Sesión iniciada",
};
