/**
 * Fonctionnalité back-office : Journal d'activité et état des sauvegardes.
 * `schema` : SQL exécuté à l'ouverture de la base (CREATE TABLE IF NOT EXISTS uniquement).
 * `register` : routes admin, appelé après l'authentification et le contrôle CSRF
 * (router monté sur /api/admin). `ctx` : { clientIp, mediaDir, tooMany }.
 *
 * Sauvegardes : le service de l'API n'a PAS accès à /var/backups/haythi (InaccessiblePaths).
 * Elle lit donc seulement le fichier d'état que `scripts/backup.js` écrit dans le dossier de
 * données (noms, tailles, dates : aucun contenu) et dépose un fichier-déclencheur que consomme
 * l'unité systemd haythi-backup-trigger.path. Aucune commande n'est lancée depuis Node.
 */
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { listArchives } from "../backup.js";

export const schema = `
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_log_created ON audit_log (created_at);
CREATE INDEX IF NOT EXISTS audit_log_action ON audit_log (action, id);
`;

export const AUDIT_RETENTION_DAYS = 180;
export const MAX_DETAIL = 300;
const MAX_ACTOR = 160;
const MAX_IP = 64;
const PURGE_EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 86_400_000;

const MASK = "[masqué]";
const SENSITIVE_KEY = /pass|secret|totp|token|key|cl[ée]|cookie|authorization|message|text|body|content/i;

function clean(value, max) {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;

/** Retire ce qui ressemble à un secret. Les identifiants (UUID, empreinte d'image) sont conservés. */
export function redactDetail(input) {
  let text = typeof input === "string" ? input : "";
  if (input && typeof input === "object") {
    try {
      const safe = {};
      for (const [k, v] of Object.entries(input)) {
        safe[k] = SENSITIVE_KEY.test(k) ? MASK : v;
      }
      text = Object.entries(safe)
        .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`)
        .join(", ");
    } catch {
      text = "";
    }
  } else if (typeof input === "number" || typeof input === "boolean") {
    text = String(input);
  }
  return text
    .replace(
      /(pass(?:word|phrase)?|mot de passe|secret|totp|token|jeton|api[_ -]?key|cl[ée] api|authorization|cookie|bearer)(?:\s*[:=]\s*|\s+)(?!\[masqué\])\S+/gi,
      (_m, name) => `${name} ${MASK}`,
    )
    .replace(/\b(?:sk|pk|rk|re|ghp|xox[a-z])[-_][A-Za-z0-9_-]{12,}/g, MASK)
    .replace(/[A-Za-z0-9+/_=-]{32,}/g, (m) => (UUID.test(m) || SHA256.test(m) ? m : MASK));
}

/** Sans espace ni accent : l'identifiant d'une action sert de filtre. */
function cleanAction(value) {
  const action = String(value ?? "").toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 40);
  return action || "inconnu";
}

const lastPurge = new WeakMap();

/**
 * Supprime les entrées plus anciennes que la durée de conservation.
 * @returns {number} lignes supprimées
 */
export function purgeAuditLog(db, { days = AUDIT_RETENTION_DAYS, now = Date.now() } = {}) {
  const limit = new Date(now - days * DAY_MS).toISOString();
  return db.prepare("DELETE FROM audit_log WHERE created_at < ?").run(limit).changes;
}

function purgeIfDue(db, now) {
  const last = lastPurge.get(db) ?? 0;
  if (now - last < PURGE_EVERY_MS) return;
  lastPurge.set(db, now);
  purgeAuditLog(db, { now });
}

/**
 * Enregistre une action du back-office dans le journal. Ne lève jamais d'exception.
 * Détail nettoyé (secrets masqués, retours à la ligne retirés) et tronqué à 300 caractères.
 * @param {import('better-sqlite3').Database} db
 * @param {{ actor?: string, action: string, detail?: string, ip?: string }} event
 */
export function logEvent(db, event) {
  try {
    const now = Date.now();
    db.prepare(
      "INSERT INTO audit_log (created_at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)",
    ).run(
      new Date(now).toISOString(),
      clean(event?.actor, MAX_ACTOR),
      cleanAction(event?.action),
      clean(redactDetail(event?.detail), MAX_DETAIL),
      clean(event?.ip, MAX_IP),
    );
    purgeIfDue(db, now);
  } catch {
    // Le journal ne doit jamais faire échouer l'action qu'il décrit.
  }
}

// ---------------------------------------------------------------------------
// Lecture du journal

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const EXPORT_MAX_ROWS = 10_000;

function likeEscape(value) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** @returns {{ where: string, params: unknown[] }} */
function filters({ action, q, cursor }) {
  const where = [];
  const params = [];
  const actions = String(action ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 20);
  if (actions.length) {
    where.push(`action IN (${actions.map(() => "?").join(",")})`);
    params.push(...actions);
  }
  const text = String(q ?? "").trim().slice(0, 100);
  if (text) {
    const like = `%${likeEscape(text)}%`;
    where.push(
      "(actor LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\' OR action LIKE ? ESCAPE '\\' OR ip LIKE ? ESCAPE '\\')",
    );
    params.push(like, like, like, like);
  }
  if (cursor !== undefined) {
    where.push("id < ?");
    params.push(cursor);
  }
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
}

const toEntry = (r) => ({
  id: r.id,
  createdAt: r.created_at,
  actor: r.actor,
  action: r.action,
  detail: r.detail,
  ip: r.ip,
});

/**
 * Page du journal, plus récent d'abord. Curseur = id de la dernière ligne reçue.
 * @returns {{ entries: object[], nextCursor: string | null }}
 */
export function listAudit(db, { cursor, limit, action, q } = {}) {
  const size = Math.min(Math.max(Number.parseInt(limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const { where, params } = filters({ action, q, cursor });
  const rows = db
    .prepare(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, size + 1);
  const more = rows.length > size;
  const entries = rows.slice(0, size).map(toEntry);
  return { entries, nextCursor: more ? String(entries[entries.length - 1].id) : null };
}

export function listAuditActions(db) {
  return db.prepare("SELECT DISTINCT action FROM audit_log ORDER BY action").all().map((r) => r.action);
}

/** Neutralise l'injection de formule (Excel, LibreOffice) puis protège les séparateurs. */
export function csvCell(value) {
  let text = String(value ?? "").replace(/\r?\n|\r/g, " ");
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[";,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function auditCsv(db, { action, q } = {}) {
  const { where, params } = filters({ action, q });
  const rows = db
    .prepare(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, EXPORT_MAX_ROWS);
  const lines = [["date (UTC)", "acteur", "action", "détail", "adresse IP"].join(";")];
  for (const r of rows) {
    lines.push([r.created_at, r.actor, r.action, r.detail, r.ip].map(csvCell).join(";"));
  }
  // BOM : Excel lit l'UTF-8 ; séparateur « ; » (Excel en français).
  return `﻿${lines.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------------------
// Sauvegardes

export const STALE_AFTER_MS = 36 * 60 * 60 * 1000;
export const TRIGGER_NAME = "backup-trigger";
export const STATUS_NAME = "backup-status.json";
export const TRIGGER_MIN_INTERVAL_MS = 10 * 60 * 1000;
const RUNNING_MAX_MS = 35 * 60 * 1000;
/** Au-delà, le déclencheur n'a pas été pris en compte par systemd. */
const PENDING_STUCK_MS = 3 * 60 * 1000;

const isoOrNull = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const textOrNull = (v, max = 300) => (typeof v === "string" ? clean(v, max) : null);

function sanitizeArchives(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && typeof a.name === "string" && /^haythi-[0-9TZ]+\.tar\.gz(\.enc)?$/.test(a.name))
    .map((a) => ({
      name: a.name,
      size: Number.isFinite(a.size) ? a.size : 0,
      at: isoOrNull(a.at),
      encrypted: a.name.endsWith(".enc"),
    }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 60);
}

/**
 * État des sauvegardes. `statusFile` : écrit par scripts/backup.js ; `backupDir` : lecture directe
 * (développement seulement : en production le service de l'API ne voit pas ce dossier).
 * @returns {Promise<object>}
 */
export async function readBackupStatus({ statusFile, backupDir, triggerFile, now = Date.now() } = {}) {
  let status = null;
  if (statusFile) {
    try {
      status = JSON.parse(await readFile(statusFile, "utf8"));
    } catch {
      status = null;
    }
  }
  let archives = status ? sanitizeArchives(status.archives) : [];
  let source = status ? "status" : null;
  if (!status && backupDir) {
    try {
      archives = sanitizeArchives(await listArchives(backupDir));
      source = "directory";
    } catch {
      archives = [];
    }
  }

  let pending = null;
  if (triggerFile) {
    const info = await stat(triggerFile).catch(() => null);
    if (info) {
      const since = new Date(info.mtimeMs).toISOString();
      pending = { since, stuck: now - info.mtimeMs > PENDING_STUCK_MS };
    }
  }

  if (!source) {
    return { available: false, pending: null, archives: [], count: 0, last: null };
  }

  const last = archives[0] ?? null;
  const lastAt = last?.at ? Date.parse(last.at) : null;
  const run = status?.lastRun && typeof status.lastRun === "object" ? status.lastRun : null;
  const startedAt = isoOrNull(status?.running?.startedAt);
  const running =
    startedAt && now - Date.parse(startedAt) < RUNNING_MAX_MS ? { startedAt } : null;
  const lastRun = run
    ? {
        ok: run.ok === true,
        at: isoOrNull(run.at),
        message: textOrNull(run.message),
        warnings: Number.isInteger(run.warnings) ? run.warnings : 0,
      }
    : null;
  return {
    available: true,
    source,
    archives,
    count: archives.length,
    last,
    lastRun,
    running,
    pending,
    encrypted: last ? last.encrypted : typeof status?.encrypted === "boolean" ? status.encrypted : null,
    retentionDays: Number.isInteger(status?.retentionDays) ? status.retentionDays : null,
    stale: lastAt === null || now - lastAt > STALE_AFTER_MS,
    updatedAt: isoOrNull(status?.writtenAt),
    canTrigger: Boolean(triggerFile),
    minIntervalSeconds: TRIGGER_MIN_INTERVAL_MS / 1000,
  };
}

/**
 * @param {import('express').Router} router
 * @param {{ clientIp: Function, mediaDir?: string, tooMany: object }} ctx
 * @param {{ statusFile?: string, backupDir?: string, triggerFile?: string, minIntervalMs?: number }} [opts]
 */
export function register(router, ctx, opts = {}) {
  const dataDir = ctx.mediaDir ? dirname(resolve(ctx.mediaDir)) : null;
  const statusFile =
    opts.statusFile ??
    (process.env.BACKUP_STATUS_FILE || (dataDir ? join(dataDir, STATUS_NAME) : undefined));
  const triggerFile = opts.triggerFile ?? (dataDir ? join(dataDir, TRIGGER_NAME) : undefined);
  const backupDir = opts.backupDir ?? (process.env.BACKUP_DIR || undefined);
  const minIntervalMs = opts.minIntervalMs ?? TRIGGER_MIN_INTERVAL_MS;
  let lastRequestAt = 0;

  router.get("/journal", (req, res) => {
    const db = req.app.locals.db;
    const { cursor, limit, action, q } = req.query;
    const text = (v) => (typeof v === "string" ? v : undefined);
    let cursorId;
    if (cursor !== undefined) {
      cursorId = typeof cursor === "string" && /^\d{1,15}$/.test(cursor) ? Number(cursor) : null;
      if (cursorId === null) {
        res.status(400).json({ error: "invalid_cursor" });
        return;
      }
    }
    const page = listAudit(db, { cursor: cursorId, limit: text(limit), action: text(action), q: text(q) });
    res.json({
      ...page,
      actions: cursorId === undefined ? listAuditActions(db) : undefined,
      retentionDays: AUDIT_RETENTION_DAYS,
    });
  });

  router.get("/journal/export.csv", (req, res) => {
    const text = (v) => (typeof v === "string" ? v : undefined);
    const csv = auditCsv(req.app.locals.db, { action: text(req.query.action), q: text(req.query.q) });
    const day = new Date().toISOString().slice(0, 10);
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="journal-haythi-${day}.csv"`);
    logEvent(req.app.locals.db, {
      actor: req.admin?.email,
      action: "journal_export",
      detail: "export CSV du journal",
      ip: ctx.clientIp(req),
    });
    res.send(csv);
  });

  router.get("/backups", async (_req, res, next) => {
    try {
      res.json(await readBackupStatus({ statusFile, backupDir, triggerFile }));
    } catch (err) {
      next(err);
    }
  });

  // Dépose un fichier que l'unité systemd haythi-backup-trigger.path consomme.
  router.post("/backups/run", async (req, res, next) => {
    try {
      const status = await readBackupStatus({ statusFile, backupDir, triggerFile });
      if (!status.available || !triggerFile) {
        res.status(503).json({ error: "backup_unavailable" });
        return;
      }
      const wait = lastRequestAt + minIntervalMs - Date.now();
      if (wait > 0) {
        res.set("Retry-After", String(Math.ceil(wait / 1000)));
        res.status(429).json({ ...ctx.tooMany, retryAfter: Math.ceil(wait / 1000) });
        return;
      }
      if (status.pending || status.running) {
        res.status(409).json({ error: "already_running" });
        return;
      }
      await mkdir(dirname(triggerFile), { recursive: true });
      // Aucun contenu utile : seule l'existence du fichier compte.
      await writeFile(triggerFile, `${new Date().toISOString()}\n`, { flag: "wx", mode: 0o600 });
      lastRequestAt = Date.now();
      logEvent(req.app.locals.db, {
        actor: req.admin?.email,
        action: "backup_run",
        detail: "sauvegarde manuelle demandée",
        ip: ctx.clientIp(req),
      });
      res.status(202).json({ ok: true, requestedAt: new Date(lastRequestAt).toISOString() });
    } catch (err) {
      if (err?.code === "EEXIST") {
        res.status(409).json({ error: "already_running" });
        return;
      }
      next(err);
    }
  });
}
