import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface DaemonProject {
  id: string;
  name: string;
  path: string;
  gitBranch: string;
  hasWorktrees: boolean;
  createdAt: string;
}

export interface DaemonThread {
  id: string;
  projectId: string;
  title: string;
  status: string;
  branch: string;
  worktreePath: string | null;
  activeProvider: string;
  activeModel: string;
  activeAccountId: string | null;
  reasoningLevel: string;
  accessMode: string;
  planMode: boolean;
  archived: boolean;
  pinned: boolean;
  updatedAt: string;
}

export interface JournalEventRow {
  seq: number;
  threadId: string;
  eventType: string;
  payloadJson: string;
  createdAt: string;
}

const ZETA_DATA_DIR = join(homedir(), ".zetacode");
mkdirSync(ZETA_DATA_DIR, { recursive: true });
const DB_PATH = process.env.ZETA_DB_PATH || join(ZETA_DATA_DIR, "zetacode.sqlite");

export class ZetaDatabase {
  readonly db: Database;

  constructor(dbPath = DB_PATH) {
    this.db = new Database(dbPath, { create: true });
    this.db.run("PRAGMA journal_mode = WAL;");
    this.db.run("PRAGMA synchronous = NORMAL;");
    this.db.run("PRAGMA temp_store = MEMORY;");
    this.db.run("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  private migrate(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        path TEXT NOT NULL UNIQUE,
        git_branch TEXT NOT NULL DEFAULT 'main',
        has_worktrees INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS threads (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'idle',
        branch TEXT NOT NULL DEFAULT 'main',
        worktree_path TEXT,
        active_provider TEXT NOT NULL,
        active_model TEXT NOT NULL,
        active_account_id TEXT,
        reasoning_level TEXT NOT NULL DEFAULT 'medium',
        access_mode TEXT NOT NULL DEFAULT 'auto-accept-edits',
        plan_mode INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        role TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        blocks_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS event_journal (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS compact_states (
        thread_id TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        pending_packet TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_sessions (
        thread_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        session_id TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (thread_id, provider)
      );

      CREATE TABLE IF NOT EXISTS provider_commands (
        provider TEXT PRIMARY KEY,
        commands_json TEXT NOT NULL,
        skills_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_journal_thread_seq
        ON event_journal(thread_id, seq);
      CREATE INDEX IF NOT EXISTS idx_messages_thread
        ON messages(thread_id, created_at);
    `);
    // Safe migration for existing DBs created before `pending_packet` column existed
    try {
      this.db.run(`ALTER TABLE compact_states ADD COLUMN pending_packet TEXT`);
    } catch {
      // Column already exists
    }
  }

  listProjects(): DaemonProject[] {
    const rows = this.db
      .query(
        `SELECT id, name, path, git_branch, has_worktrees, created_at
         FROM projects ORDER BY created_at DESC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      path: String(r.path),
      gitBranch: String(r.git_branch),
      hasWorktrees: Boolean(r.has_worktrees),
      createdAt: String(r.created_at),
    }));
  }

  upsertProject(input: Omit<DaemonProject, "createdAt">): DaemonProject {
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO projects (id, name, path, git_branch, has_worktrees, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET
         name = excluded.name,
         git_branch = excluded.git_branch,
         has_worktrees = excluded.has_worktrees`,
      [
        input.id,
        input.name,
        input.path,
        input.gitBranch,
        input.hasWorktrees ? 1 : 0,
        now,
      ],
    );
    const existing = this.db
      .query(`SELECT id, name, path, git_branch, has_worktrees, created_at FROM projects WHERE path = ?`)
      .get(input.path) as Record<string, unknown>;
    return {
      id: String(existing.id),
      name: String(existing.name),
      path: String(existing.path),
      gitBranch: String(existing.git_branch),
      hasWorktrees: Boolean(existing.has_worktrees),
      createdAt: String(existing.created_at),
    };
  }

  listThreads(): DaemonThread[] {
    const rows = this.db
      .query(`SELECT * FROM threads ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      title: String(r.title),
      status: String(r.status),
      branch: String(r.branch),
      worktreePath: r.worktree_path ? String(r.worktree_path) : null,
      activeProvider: String(r.active_provider),
      activeModel: String(r.active_model),
      activeAccountId: r.active_account_id ? String(r.active_account_id) : null,
      reasoningLevel: String(r.reasoning_level),
      accessMode: String(r.access_mode),
      planMode: Boolean(r.plan_mode),
      archived: Boolean(r.archived),
      pinned: Boolean(r.pinned),
      updatedAt: String(r.updated_at),
    }));
  }

  createThread(t: DaemonThread): DaemonThread {
    this.db.run(
      `INSERT INTO threads (
        id, project_id, title, status, branch, worktree_path,
        active_provider, active_model, active_account_id,
        reasoning_level, access_mode, plan_mode, archived, pinned, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.id,
        t.projectId,
        t.title,
        t.status,
        t.branch,
        t.worktreePath,
        t.activeProvider,
        t.activeModel,
        t.activeAccountId,
        t.reasoningLevel,
        t.accessMode,
        t.planMode ? 1 : 0,
        t.archived ? 1 : 0,
        t.pinned ? 1 : 0,
        t.updatedAt,
      ],
    );
    return t;
  }

  updateThreadStatus(threadId: string, status: string): void {
    this.db.run(`UPDATE threads SET status = ?, updated_at = ? WHERE id = ?`, [
      status,
      new Date().toISOString(),
      threadId,
    ]);
  }

  updateThreadProvider(threadId: string, provider: string, model: string): void {
    this.db.run(
      `UPDATE threads SET active_provider = ?, active_model = ?, updated_at = ? WHERE id = ?`,
      [provider, model, new Date().toISOString(), threadId],
    );
  }

  saveMessage(msg: {
    id: string;
    threadId: string;
    role: string;
    provider?: string;
    model?: string;
    blocks: unknown[];
    createdAt: string;
  }): void {
    this.db.run(
      `INSERT OR REPLACE INTO messages (id, thread_id, role, provider, model, blocks_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        msg.id,
        msg.threadId,
        msg.role,
        msg.provider ?? null,
        msg.model ?? null,
        JSON.stringify(msg.blocks),
        msg.createdAt,
      ],
    );
  }

  getThreadMessages(threadId: string): {
    id: string;
    threadId: string;
    role: string;
    provider?: string;
    model?: string;
    blocks: unknown[];
    createdAt: string;
  }[] {
    const rows = this.db
      .query(`SELECT * FROM messages WHERE thread_id = ? ORDER BY rowid ASC`)
      .all(threadId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      threadId: String(r.thread_id),
      role: String(r.role),
      provider: r.provider ? String(r.provider) : undefined,
      model: r.model ? String(r.model) : undefined,
      blocks: JSON.parse(String(r.blocks_json)) as unknown[],
      createdAt: String(r.created_at),
    }));
  }

  appendEvent(threadId: string, eventType: string, payload: Record<string, unknown>): number {
    const now = new Date().toISOString();
    const res = this.db.run(
      `INSERT INTO event_journal (thread_id, event_type, payload_json, created_at)
       VALUES (?, ?, ?, ?)`,
      [threadId, eventType, JSON.stringify(payload), now],
    );
    return Number(res.lastInsertRowid);
  }

  getEventsSince(afterSeq: number, threadId?: string): JournalEventRow[] {
    const rows = (
      threadId
        ? this.db
            .query(
              `SELECT seq, thread_id, event_type, payload_json, created_at
               FROM event_journal WHERE seq > ? AND thread_id = ? ORDER BY seq ASC LIMIT 500`,
            )
            .all(afterSeq, threadId)
        : this.db
            .query(
              `SELECT seq, thread_id, event_type, payload_json, created_at
               FROM event_journal WHERE seq > ? ORDER BY seq ASC LIMIT 500`,
            )
            .all(afterSeq)
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      seq: Number(r.seq),
      threadId: String(r.thread_id),
      eventType: String(r.event_type),
      payloadJson: String(r.payload_json),
      createdAt: String(r.created_at),
    }));
  }

  pruneOldEvents(maxKeep = 2000): void {
    this.db.run(
      `DELETE FROM event_journal
       WHERE seq <= (
         SELECT seq FROM event_journal
         ORDER BY seq DESC
         LIMIT 1 OFFSET ?
       )`,
      [maxKeep],
    );
  }

  getProviderSession(threadId: string, provider: string): string | null {
    const row = this.db
      .query(`SELECT session_id FROM provider_sessions WHERE thread_id = ? AND provider = ?`)
      .get(threadId, provider) as { session_id?: string } | null;
    return row?.session_id ?? null;
  }

  saveProviderSession(threadId: string, provider: string, sessionId: string): void {
    this.db.run(
      `INSERT INTO provider_sessions (thread_id, provider, session_id, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(thread_id, provider) DO UPDATE SET
         session_id = excluded.session_id,
         updated_at = excluded.updated_at`,
      [threadId, provider, sessionId, new Date().toISOString()],
    );
  }

  clearProviderSession(threadId: string, provider: string): void {
    this.db.run(
      `DELETE FROM provider_sessions WHERE thread_id = ? AND provider = ?`,
      [threadId, provider],
    );
  }

  saveProviderCommands(provider: string, commands: string[], skills: string[]): void {
    this.db.run(
      `INSERT INTO provider_commands (provider, commands_json, skills_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(provider) DO UPDATE SET
         commands_json = excluded.commands_json,
         skills_json = excluded.skills_json,
         updated_at = excluded.updated_at`,
      [
        provider,
        JSON.stringify(commands),
        JSON.stringify(skills),
        new Date().toISOString(),
      ],
    );
  }

  getProviderCommands(provider: string): { commands: string[]; skills: string[] } {
    const row = this.db
      .query(`SELECT commands_json, skills_json FROM provider_commands WHERE provider = ?`)
      .get(provider) as { commands_json?: string; skills_json?: string } | null;
    if (!row) return { commands: [], skills: [] };
    try {
      return {
        commands: JSON.parse(row.commands_json ?? "[]") as string[],
        skills: JSON.parse(row.skills_json ?? "[]") as string[],
      };
    } catch {
      return { commands: [], skills: [] };
    }
  }

  saveCompactHandoff(threadId: string, state: unknown, pendingPacket: string): void {
    this.db.run(
      `INSERT INTO compact_states (thread_id, state_json, pending_packet, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(thread_id) DO UPDATE SET
         state_json = excluded.state_json,
         pending_packet = excluded.pending_packet,
         updated_at = excluded.updated_at`,
      [threadId, JSON.stringify(state), pendingPacket, new Date().toISOString()],
    );
  }

  consumePendingHandoffPacket(threadId: string): string | null {
    const row = this.db
      .query(`SELECT pending_packet FROM compact_states WHERE thread_id = ?`)
      .get(threadId) as { pending_packet?: string | null } | null;
    const packet = row?.pending_packet ?? null;
    if (packet) {
      this.db.run(`UPDATE compact_states SET pending_packet = NULL WHERE thread_id = ?`, [
        threadId,
      ]);
    }
    return packet;
  }

  close(): void {
    this.db.close();
  }
}
