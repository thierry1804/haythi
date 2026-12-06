import { z } from "zod";

import { logEvent } from "./journal.js";

/**
 * Fonctionnalité back-office : Réglages du site (SEO, contact, entreprise, réseaux).
 * Un seul document JSON (ligne id = 1), validé strictement ; les textes sont stockés bruts
 * (aucune balise acceptée) et échappés par ceux qui les affichent.
 */
export const schema = `
CREATE TABLE IF NOT EXISTS site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`;

export const SOCIAL_KEYS = ["linkedin", "github", "x", "facebook", "instagram", "youtube"];

export const DEFAULTS = Object.freeze({
  seo: {
    FR: {
      title: "Consultant IT Freelance — Développement Web, Conseil SI & Architecture | HAYTHI",
      description:
        "Consultant IT freelance (15+ ans) : développement web, conseil et audit SI, architecture applicative, management de projets Agile/PMP. Interventions remote et internationales. Contactez HAYTHI.",
    },
    EN: {
      title: "Freelance IT Consultant — Web Development, IT Advisory & Architecture | HAYTHI",
      description:
        "Freelance IT consultant (15+ years): web development, IT advisory & audit, application architecture, Agile/PMP project management. Remote and international engagements. Contact HAYTHI.",
    },
    ogImage: "",
  },
  contact: { notifyEmail: "", phone: "", address: "" },
  company: {
    name: "HAYTHI",
    legalForm: "",
    registration: "",
    address: "",
    email: "contact@haythi.mg",
    director: "",
    hostName: "",
    hostAddress: "",
  },
  social: Object.fromEntries(SOCIAL_KEYS.map((k) => [k, ""])),
});

// --- validation ------------------------------------------------------------

// Pas de balise HTML, pas de caractère de contrôle (sauf saut de ligne pour les adresses).
const noMarkup = (s) => !/[<>]/.test(s);
// eslint-disable-next-line no-control-regex
const noControl = (s) => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s);

const text = (max, { multiline = false } = {}) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(noMarkup, "markup")
    .refine(noControl, "control")
    .refine((s) => multiline || !/[\r\n]/.test(s), "newline");

const email = z.union([z.literal(""), z.string().trim().max(160).email().refine(noMarkup)]);
const phone = z.string().trim().max(30).regex(/^[+0-9 ().-]*$/, "phone");

const httpsUrl = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .max(300)
    .refine((s) => {
      try {
        const u = new URL(s);
        return u.protocol === "https:" && !u.username && !u.password && !/[\s<>"']/.test(s);
      } catch {
        return false;
      }
    }, "https"),
]);

// Image de partage : URL https ou chemin du site (téléversement : /api/media/…).
const imageRef = z.union([
  z.literal(""),
  httpsUrl,
  z
    .string()
    .trim()
    .max(300)
    .regex(/^\/(?!\/)[A-Za-z0-9._~\-/%]*$/, "path"),
]);

const lang = z.object({ title: text(120), description: text(320) }).strict();

export const settingsSchema = z
  .object({
    seo: z.object({ FR: lang, EN: lang, ogImage: imageRef }).strict(),
    contact: z.object({ notifyEmail: email, phone, address: text(300, { multiline: true }) }).strict(),
    company: z
      .object({
        name: text(120),
        legalForm: text(120),
        registration: text(160),
        address: text(300, { multiline: true }),
        email,
        director: text(120),
        hostName: text(120),
        hostAddress: text(300, { multiline: true }),
      })
      .strict(),
    social: z.object(Object.fromEntries(SOCIAL_KEYS.map((k) => [k, httpsUrl]))).strict(),
  })
  .strict();

const clone = (v) => JSON.parse(JSON.stringify(v));

/** Fusionne `stored` sur les valeurs par défaut, champ par champ (seules les clés connues, chaînes). */
function withDefaults(stored) {
  const out = clone(DEFAULTS);
  const fill = (target, source) => {
    if (!source || typeof source !== "object") return;
    for (const key of Object.keys(target)) {
      if (typeof target[key] === "object") fill(target[key], source[key]);
      else if (typeof source[key] === "string") target[key] = source[key];
    }
  };
  fill(out, stored);
  return out;
}

/**
 * Réglages complets (valeurs par défaut incluses). Un contenu stocké devenu invalide
 * retombe sur les valeurs par défaut plutôt que de casser le site.
 * @param {import('better-sqlite3').Database} db
 */
export function getSiteSettings(db) {
  let stored = null;
  try {
    const row = db.prepare("SELECT data FROM site_settings WHERE id = 1").get();
    if (row) stored = JSON.parse(row.data);
  } catch {
    stored = null;
  }
  const merged = withDefaults(stored);
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : clone(DEFAULTS);
}

export function saveSiteSettings(db, settings) {
  db.prepare(
    "INSERT INTO site_settings (id, data, updated_at) VALUES (1, ?, ?) " +
      "ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
  ).run(JSON.stringify(settings), new Date().toISOString());
}

/** Sous-ensemble servi sans authentification : jamais l'adresse qui reçoit les messages. */
export function publicSiteSettings(settings) {
  return {
    seo: settings.seo,
    social: settings.social,
    contact: { phone: settings.contact.phone, address: settings.contact.address },
    company: settings.company,
  };
}

/** Adresse qui reçoit les messages du formulaire : réglage du back-office, sinon `fallback` (env). */
export function getNotifyEmail(db, fallback) {
  try {
    return getSiteSettings(db).contact.notifyEmail || fallback;
  } catch {
    return fallback;
  }
}

/** Sections dont le contenu diffère (pour le journal). */
function changedSections(before, after) {
  return Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

// Envoi de test : quelques envois par heure et par compte, pour ne pas épuiser le quota du service d'e-mail.
const TEST_MAX = 5;
const TEST_WINDOW_MS = 60 * 60 * 1000;
const testSends = new Map();
function testAllowed(key, now = Date.now()) {
  const recent = (testSends.get(key) || []).filter((t) => now - t < TEST_WINDOW_MS);
  if (recent.length >= TEST_MAX) {
    testSends.set(key, recent);
    return false;
  }
  recent.push(now);
  testSends.set(key, recent);
  return true;
}

/** @param {import('express').Router} router */
export function register(router, ctx) {
  const { resend, resendFrom, resendTo, refreshSite } = ctx;

  router.get("/site-settings", (req, res) => {
    res.json({ settings: getSiteSettings(req.app.locals.db), defaults: DEFAULTS });
  });

  router.put("/site-settings", async (req, res, next) => {
    try {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))].slice(0, 20);
        res.status(400).json({ error: "invalid_payload", fields });
        return;
      }
      const db = req.app.locals.db;
      const before = getSiteSettings(db);
      saveSiteSettings(db, parsed.data);
      const sections = changedSections(before, parsed.data);
      logEvent(db, {
        actor: req.admin?.email,
        action: "settings.update",
        detail: sections.length ? sections.join(", ") : "aucun changement",
        ip: ctx.clientIp?.(req),
      });
      const site = refreshSite ? await refreshSite() : undefined;
      res.json({ ok: true, settings: getSiteSettings(db), site });
    } catch (err) {
      next(err);
    }
  });

  router.post("/site-settings/test-email", async (req, res, next) => {
    try {
      if (!resend) {
        res.status(503).json({ error: "mail_unavailable" });
        return;
      }
      if (!testAllowed(req.admin?.email || ctx.clientIp?.(req) || "unknown")) {
        res.status(429).json(ctx.tooMany || { error: "rate_limit" });
        return;
      }
      const to = getNotifyEmail(req.app.locals.db, resendTo);
      const result = await resend.emails.send({
        from: resendFrom,
        to: [to],
        subject: "[HAYTHI] E-mail de test",
        text: "Ceci est un e-mail de test envoyé depuis le back-office HAYTHI.\nVous recevrez les messages du formulaire de contact à cette adresse.",
        tags: [{ name: "source", value: "settings-test" }],
      });
      if (result?.error) {
        console.error("[haythi-api] settings test mail error", JSON.stringify(result.error));
        res.status(502).json({ error: "upstream_rejected" });
        return;
      }
      res.json({ ok: true, to });
    } catch (err) {
      console.error("[haythi-api] settings test mail throw", err?.message || err);
      res.status(502).json({ error: "upstream_failed" });
    }
    void next;
  });
}
