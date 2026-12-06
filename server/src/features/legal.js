/**
 * Fonctionnalité back-office : pages légales (mentions, conditions d'utilisation, conditions de vente,
 * confidentialité), par langue. Un brouillon de travail par document, des versions publiées conservées.
 * Routes admin (montées sur /api/admin) : /legal ; routes publiques : createPublicLegalRouter().
 */
import express from "express";
import { z } from "zod";

import { logEvent } from "./journal.js";
import { getSiteSettings } from "./siteSettings.js";
import { TEMPLATES } from "./legalTemplates.js";

export const LEGAL_TYPES = ["mentions", "terms", "sales", "privacy"];
export const LEGAL_LANGS = ["FR", "EN"];
const KEEP_VERSIONS = 30;
const MAX_TITLE = 200;
const MAX_BODY = 60_000;

export const VARIABLES = [
  "company.name",
  "company.legalForm",
  "company.registration",
  "company.address",
  "company.email",
  "company.director",
  "company.hostName",
  "company.hostAddress",
];
/** Informations d'entreprise nécessaires à des pages complètes. */
export const REQUIRED_COMPANY = ["name", "legalForm", "registration", "address", "email", "director", "hostName", "hostAddress"];

export const schema = `
CREATE TABLE IF NOT EXISTS legal_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  lang TEXT NOT NULL,
  state TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  actor TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS legal_documents_unique ON legal_documents (type, lang, state, version);
`;

const saveSchema = z.object({ title: z.string().trim().min(1).max(MAX_TITLE), body: z.string().max(MAX_BODY) }).strict();
const restoreSchema = z.object({ version: z.number().int().min(1) }).strict();

// ---------------------------------------------------------------- données

export const isType = (t) => LEGAL_TYPES.includes(t);
export const isLang = (l) => LEGAL_LANGS.includes(l);

const row = (db, type, lang, state, version = 0) =>
  db.prepare("SELECT * FROM legal_documents WHERE type=? AND lang=? AND state=? AND version=?").get(type, lang, state, version);

export const getDraftRow = (db, type, lang) => row(db, type, lang, "draft");

export function getLiveRow(db, type, lang) {
  return (
    db.prepare("SELECT * FROM legal_documents WHERE type=? AND lang=? AND state='published' ORDER BY version DESC LIMIT 1").get(type, lang) ?? null
  );
}

export function listVersions(db, type, lang) {
  return db
    .prepare("SELECT version, title, actor, created_at AS publishedAt FROM legal_documents WHERE type=? AND lang=? AND state='published' ORDER BY version DESC")
    .all(type, lang);
}

/** Brouillon enregistré, sinon le modèle de départ (non enregistré). */
export function currentDraft(db, type, lang) {
  const r = getDraftRow(db, type, lang);
  if (r) return { title: r.title, body: r.body, updatedAt: r.updated_at, isTemplate: false };
  const t = TEMPLATES[type][lang];
  return { title: t.title, body: t.body, updatedAt: null, isTemplate: true };
}

function writeDraft(db, type, lang, { title, body }, actor) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO legal_documents (type, lang, state, version, title, body, actor, created_at, updated_at)
     VALUES (?, ?, 'draft', 0, ?, ?, ?, ?, ?)
     ON CONFLICT (type, lang, state, version) DO UPDATE SET title=excluded.title, body=excluded.body, actor=excluded.actor, updated_at=excluded.updated_at`,
  ).run(type, lang, title, body, actor ?? null, now, now);
  return now;
}

function publishDraft(db, type, lang, actor) {
  const d = currentDraft(db, type, lang);
  const tx = db.transaction(() => {
    const now = new Date().toISOString();
    const last = db.prepare("SELECT MAX(version) AS v FROM legal_documents WHERE type=? AND lang=? AND state='published'").get(type, lang).v ?? 0;
    const version = last + 1;
    db.prepare(
      "INSERT INTO legal_documents (type, lang, state, version, title, body, actor, created_at, updated_at) VALUES (?, ?, 'published', ?, ?, ?, ?, ?, ?)",
    ).run(type, lang, version, d.title, d.body, actor ?? null, now, now);
    if (d.isTemplate) writeDraft(db, type, lang, d, actor);
    db.prepare(
      `DELETE FROM legal_documents WHERE type=? AND lang=? AND state='published' AND version <= ?`,
    ).run(type, lang, version - KEEP_VERSIONS);
    return { version, publishedAt: now };
  });
  return tx();
}

// ---------------------------------------------------------------- variables

const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 500) : "");

export function companyOf(db) {
  let settings;
  try {
    settings = getSiteSettings(db);
  } catch {
    settings = null;
  }
  const c = settings && typeof settings.company === "object" && settings.company ? settings.company : {};
  const out = {};
  for (const k of REQUIRED_COMPANY) out[k] = clean(c[k]);
  return out;
}

export function missingCompany(db) {
  const c = companyOf(db);
  return REQUIRED_COMPANY.filter((k) => !c[k]);
}

function formatDate(iso, lang) {
  const d = new Date(iso || Date.now());
  return d.toLocaleDateString(lang === "EN" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function variableValues(db, lang, updatedAt) {
  const c = companyOf(db);
  const values = { updatedAt: formatDate(updatedAt, lang) };
  for (const k of REQUIRED_COMPANY) values[`company.${k}`] = c[k];
  return values;
}

const MD_SPECIAL = /[\\*[\]()#`<>_{}]/g;
const escapeMarkdown = (v) => v.replace(MD_SPECIAL, "\\$&").replace(/[\r\n]+/g, " ").replace(/^([-+])/, "\\$1");

/** Variables inconnues ou vides : chaîne vide (publique) ou repère visible (`mark`, aperçu). */
export function resolveVariables(body, values, mark = false) {
  const out = body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, name) => {
    const v = name === "updatedAt" || VARIABLES.includes(name) ? String(values[name] ?? "").trim() : "";
    if (v) return escapeMarkdown(v);
    return mark ? `**[${name} ?]**` : "";
  });
  // Variable vide entre marqueurs de gras : pas de « **** » affiché.
  return mark ? out : out.replace(/\*\*\s*\*\*/g, "");
}

// ---------------------------------------------------------------- présentation

function statusOf(db, type, lang) {
  const draft = getDraftRow(db, type, lang);
  const live = getLiveRow(db, type, lang);
  const dirty = Boolean(live && draft && (draft.title !== live.title || draft.body !== live.body));
  return {
    status: live ? (dirty ? "modified" : "published") : draft ? "draft" : "empty",
    version: live?.version ?? null,
    publishedAt: live?.created_at ?? null,
    updatedAt: draft?.updated_at ?? null,
  };
}

function detail(db, type, lang) {
  const d = currentDraft(db, type, lang);
  const live = getLiveRow(db, type, lang);
  return {
    type,
    lang,
    title: d.title,
    body: d.body,
    updatedAt: d.updatedAt,
    isTemplate: d.isTemplate,
    ...statusOf(db, type, lang),
    versions: listVersions(db, type, lang),
    values: variableValues(db, lang, live?.created_at ?? d.updatedAt),
    missing: missingCompany(db),
  };
}

// ---------------------------------------------------------------- routes admin

/** @param {import('express').Router} router @param {{ clientIp: Function }} _ctx */
export function register(router, _ctx) {
  const guard = (req, res, next) => {
    if (!isType(req.params.type) || !isLang(req.params.lang)) return res.status(404).json({ error: "not_found" });
    next();
  };
  const log = (req, action, type, lang, extra = "") =>
    logEvent(req.app.locals.db, { actor: req.admin?.email, action, detail: `${type}/${lang}${extra}`, ip: _ctx?.clientIp?.(req) });

  router.get("/legal", (req, res) => {
    const db = req.app.locals.db;
    const documents = LEGAL_TYPES.map((type) => ({
      type,
      langs: Object.fromEntries(LEGAL_LANGS.map((lang) => [lang, { title: currentDraft(db, type, lang).title, ...statusOf(db, type, lang) }])),
    }));
    const missing = missingCompany(db);
    res.json({ documents, company: { complete: missing.length === 0, missing }, variables: [...VARIABLES, "updatedAt"] });
  });

  router.get("/legal/:type/:lang", guard, (req, res) => {
    res.json(detail(req.app.locals.db, req.params.type, req.params.lang));
  });

  router.put("/legal/:type/:lang", guard, (req, res) => {
    const parsed = saveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_payload" });
    const { type, lang } = req.params;
    const db = req.app.locals.db;
    writeDraft(db, type, lang, parsed.data, req.admin?.email);
    log(req, "legal.save", type, lang);
    res.json(detail(db, type, lang));
  });

  router.get("/legal/:type/:lang/preview", guard, (req, res) => {
    const db = req.app.locals.db;
    const d = currentDraft(db, req.params.type, req.params.lang);
    const values = variableValues(db, req.params.lang, d.updatedAt);
    res.json({ title: d.title, body: resolveVariables(d.body, values, true) });
  });

  router.get("/legal/:type/:lang/versions/:version", guard, (req, res) => {
    const v = Number(req.params.version);
    const r = Number.isInteger(v) ? row(req.app.locals.db, req.params.type, req.params.lang, "published", v) : null;
    if (!r) return res.status(404).json({ error: "not_found" });
    res.json({ version: r.version, title: r.title, body: r.body, publishedAt: r.created_at, actor: r.actor });
  });

  router.post("/legal/:type/:lang/publish", guard, (req, res) => {
    const { type, lang } = req.params;
    const db = req.app.locals.db;
    const d = currentDraft(db, type, lang);
    if (!d.body.trim()) return res.status(400).json({ error: "empty_document" });
    const { version } = publishDraft(db, type, lang, req.admin?.email);
    log(req, "legal.publish", type, lang, ` v${version}`);
    res.json(detail(db, type, lang));
  });

  router.post("/legal/:type/:lang/restore", guard, (req, res) => {
    const parsed = restoreSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_payload" });
    const { type, lang } = req.params;
    const db = req.app.locals.db;
    const r = row(db, type, lang, "published", parsed.data.version);
    if (!r) return res.status(404).json({ error: "not_found" });
    writeDraft(db, type, lang, r, req.admin?.email);
    log(req, "legal.restore", type, lang, ` v${r.version}`);
    res.json(detail(db, type, lang));
  });

  /** Remplace le brouillon par le modèle de départ. */
  router.post("/legal/:type/:lang/reset", guard, (req, res) => {
    const { type, lang } = req.params;
    const db = req.app.locals.db;
    writeDraft(db, type, lang, TEMPLATES[type][lang], req.admin?.email);
    log(req, "legal.reset", type, lang);
    res.json(detail(db, type, lang));
  });
}

// ---------------------------------------------------------------- routes publiques

/** GET /api/legal (index des documents publiés) et GET /api/legal/:type/:lang (version publiée uniquement). */
export function createPublicLegalRouter(db) {
  const router = express.Router();
  const cache = (res) => res.set("Cache-Control", "public, max-age=60");

  router.get("/", (_req, res) => {
    const documents = {};
    for (const lang of LEGAL_LANGS) {
      documents[lang] = LEGAL_TYPES.flatMap((type) => {
        const live = getLiveRow(db, type, lang);
        return live ? [{ type, title: live.title }] : [];
      });
    }
    res.set("Cache-Control", "public, max-age=15");
    res.json({ documents });
  });

  router.get("/:type/:lang", (req, res) => {
    const { type, lang } = req.params;
    const live = isType(type) && isLang(lang) ? getLiveRow(db, type, lang) : null;
    if (!live) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
    cache(res);
    res.json({
      type,
      lang,
      title: live.title,
      body: resolveVariables(live.body, variableValues(db, lang, live.created_at)),
      version: live.version,
      updatedAt: live.created_at,
    });
  });

  return router;
}
