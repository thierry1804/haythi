import { z } from "zod";

import { createSeenStore, getSettings, getStats, parseSettings, REASONS, saveSettings, scanContent, DEFAULT_SETTINGS, isIpBlocked } from "../spam.js";
import { logEvent } from "./journal.js";

/**
 * Fonctionnalité back-office : Anti-spam.
 * `schema` : SQL exécuté à l'ouverture de la base (CREATE TABLE IF NOT EXISTS uniquement).
 * `register` : routes admin, appelé après l'authentification et le contrôle CSRF
 * (router monté sur /api/admin). `ctx` : { clientIp, mediaDir, tooMany }.
 */
export const schema = `
CREATE TABLE IF NOT EXISTS antispam_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS spam_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  defense TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  quarantined INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS spam_log_created ON spam_log (created_at);
`;

const testSchema = z
  .object({
    message: z.string().max(4000).default(""),
    name: z.string().max(120).optional().default(""),
    company: z.string().max(160).optional().default(""),
    email: z.string().max(160).optional().default(""),
    ip: z.string().max(64).optional().default(""),
  })
  .strict();

/** Résumé lisible des sections modifiées (sans contenu des listes). */
function changedSections(before, after) {
  return Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

/** @param {import('express').Router} router @param {{ clientIp: Function, mediaDir?: string, tooMany: object }} ctx */
export function register(router, ctx) {
  const seen = createSeenStore();
  const clientIp = ctx?.clientIp;

  router.get("/antispam/settings", (req, res) => {
    res.json({ settings: getSettings(req.app.locals.db), defaults: DEFAULT_SETTINGS });
  });

  router.put("/antispam/settings", (req, res) => {
    const db = req.app.locals.db;
    const parsed = parseSettings(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: "invalid_payload", issues: parsed.issues });
      return;
    }
    const before = getSettings(db);
    saveSettings(db, parsed.settings);
    const changed = changedSections(before, parsed.settings);
    logEvent(db, {
      actor: req.admin?.email,
      action: "antispam.update",
      detail: changed.length ? `Sections modifiées : ${changed.join(", ")}` : "Aucun changement",
      ip: clientIp ? clientIp(req) : undefined,
    });
    res.json({ settings: parsed.settings });
  });

  router.get("/antispam/stats", (req, res) => {
    res.json(getStats(req.app.locals.db));
  });

  // Teste un texte contre les règles de contenu et les listes, sans rien envoyer ni enregistrer.
  router.post("/antispam/test", (req, res) => {
    const parsed = testSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_payload" });
      return;
    }
    const { ip, ...data } = parsed.data;
    const settings = getSettings(req.app.locals.db);
    const hits = scanContent(data, settings, { seen });
    if (ip && isIpBlocked(ip, settings)) hits.unshift({ reason: "BLOCKED_IP", detail: ip });
    res.json({
      spam: hits.length > 0,
      hits: hits.map((h) => ({ reason: h.reason, label: REASONS[h.reason] || h.reason, detail: h.detail || "" })),
      quarantine: hits.length > 0 && settings.quarantine.enabled,
    });
  });
}
