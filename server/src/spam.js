import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { createLead } from "./leads.js";

/* ------------------------------------------------------------------ */
/* Réglages                                                            */
/* ------------------------------------------------------------------ */

const shortList = (max, len) => z.array(z.string().trim().min(1).max(len)).max(max);

export const settingsSchema = z
  .object({
    honeypot: z.object({ enabled: z.boolean() }).strict(),
    minDelay: z
      .object({
        enabled: z.boolean(),
        seconds: z.number().int().min(1).max(60),
        maxAgeMinutes: z.number().int().min(5).max(1440),
        requireToken: z.boolean(),
      })
      .strict(),
    rateLimit: z
      .object({
        enabled: z.boolean(),
        max: z.number().int().min(1).max(500),
        windowMinutes: z.number().int().min(1).max(1440),
      })
      .strict(),
    content: z
      .object({
        enabled: z.boolean(),
        maxLinks: z.number().int().min(0).max(20),
        blockedWords: shortList(100, 50),
        detectRepeats: z.boolean(),
        detectSuspicious: z.boolean(),
        detectHeaderInjection: z.boolean(),
      })
      .strict(),
    blocklist: z
      .object({
        enabled: z.boolean(),
        emails: shortList(100, 120),
        domains: shortList(100, 80),
        ips: shortList(100, 45),
      })
      .strict(),
    disposable: z.object({ enabled: z.boolean() }).strict(),
    quarantine: z.object({ enabled: z.boolean() }).strict(),
  })
  .strict();

export const DEFAULT_SETTINGS = Object.freeze({
  honeypot: { enabled: true },
  minDelay: { enabled: true, seconds: 3, maxAgeMinutes: 360, requireToken: false },
  rateLimit: { enabled: true, max: 20, windowMinutes: 15 },
  content: {
    enabled: true,
    maxLinks: 2,
    blockedWords: ["viagra", "casino", "crypto invest", "forex", "seo rank", "buyer list", "nigerian prince"],
    detectRepeats: true,
    detectSuspicious: true,
    detectHeaderInjection: true,
  },
  blocklist: { enabled: true, emails: [], domains: [], ips: [] },
  disposable: { enabled: false },
  quarantine: { enabled: false },
});

const clone = (v) => JSON.parse(JSON.stringify(v));

/** Normalise les listes (minuscules, sans doublon). */
function normalizeSettings(s) {
  const low = (arr) => [...new Set(arr.map((x) => x.trim().toLowerCase()).filter(Boolean))];
  return {
    ...s,
    content: { ...s.content, blockedWords: low(s.content.blockedWords) },
    blocklist: {
      ...s.blocklist,
      emails: low(s.blocklist.emails),
      domains: low(s.blocklist.domains.map((d) => d.replace(/^@/, ""))),
      ips: [...new Set(s.blocklist.ips.map((x) => x.trim()).filter(Boolean))],
    },
  };
}

/** Valide un objet de réglages complet (strict). */
export function parseSettings(input) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  const settings = normalizeSettings(parsed.data);
  const bad = settings.blocklist.ips.find((ip) => !isIpPattern(ip));
  if (bad) return { ok: false, issues: [{ path: "blocklist.ips", message: `Adresse IP invalide : ${bad}` }] };
  const badDomain = settings.blocklist.domains.find((d) => !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(d));
  if (badDomain) return { ok: false, issues: [{ path: "blocklist.domains", message: `Domaine invalide : ${badDomain}` }] };
  const badMail = settings.blocklist.emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (badMail) return { ok: false, issues: [{ path: "blocklist.emails", message: `Adresse e-mail invalide : ${badMail}` }] };
  return { ok: true, settings };
}

export function getSettings(db) {
  try {
    const row = db.prepare("SELECT json FROM antispam_settings WHERE id = 1").get();
    if (row) {
      const parsed = settingsSchema.safeParse(JSON.parse(row.json));
      if (parsed.success) return parsed.data;
    }
  } catch {
    /* base absente ou JSON corrompu : valeurs par défaut sûres */
  }
  return clone(DEFAULT_SETTINGS);
}

export function saveSettings(db, settings) {
  db.prepare(
    `INSERT INTO antispam_settings (id, json, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
  ).run(JSON.stringify(settings), new Date().toISOString());
}

/* ------------------------------------------------------------------ */
/* Détection                                                           */
/* ------------------------------------------------------------------ */

export const REASONS = {
  BLOCKED_IP: "Adresse IP bloquée",
  HONEYPOT: "Champ piège rempli",
  TOO_FAST: "Formulaire rempli trop vite",
  TOKEN_INVALID: "Jeton falsifié ou invalide",
  TOKEN_EXPIRED: "Jeton expiré",
  TOKEN_REUSED: "Jeton déjà utilisé",
  TOKEN_MISSING: "Jeton absent",
  BLOCKED_EMAIL: "Adresse e-mail bloquée",
  BLOCKED_DOMAIN: "Domaine e-mail bloqué",
  DISPOSABLE_EMAIL: "E-mail jetable",
  TOO_MANY_LINKS: "Trop de liens",
  BLOCKED_WORD: "Mot interdit",
  SUSPICIOUS: "Caractères ou lien suspects",
  REPEATED_CHARS: "Caractères répétés",
  REPEATED_TEXT: "Texte répété",
  HEADER_INJECTION: "Injection d’en-têtes",
  RATE_LIMIT: "Limite de débit dépassée",
};

/** Raisons jamais mises en quarantaine : robot certain ou refus explicite de l'administrateur. */
const HARD_REASONS = new Set([
  "BLOCKED_IP",
  "HONEYPOT",
  "TOKEN_INVALID",
  "TOKEN_EXPIRED",
  "TOKEN_REUSED",
  "TOKEN_MISSING",
  "BLOCKED_EMAIL",
  "BLOCKED_DOMAIN",
  "HEADER_INJECTION",
  "RATE_LIMIT",
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com",
  "sharklasers.com", "grr.la", "10minutemail.com", "10minutemail.net", "tempmail.com", "temp-mail.org",
  "temp-mail.io", "tempmailo.com", "tempail.com", "throwawaymail.com", "yopmail.com", "yopmail.fr",
  "yopmail.net", "trashmail.com", "trashmail.net", "trashmail.de", "getnada.com", "nada.email",
  "maildrop.cc", "dispostable.com", "fakeinbox.com", "mailnesia.com", "mintemail.com", "mohmal.com",
  "emailondeck.com", "burnermail.io", "spambox.us", "spamgourmet.com", "mytemp.email", "moakt.com",
  "discard.email", "mailcatch.com", "mailforspam.com", "tmail.ws", "tmpmail.org", "tmpmail.net",
  "33mail.com", "anonaddy.me", "fakemail.net", "inboxkitten.com", "harakirimail.com", "jetable.org",
  "tempinbox.com", "emailfake.com", "crazymailing.com", "dropmail.me", "minuteinbox.com",
]);

const URL_SHORTENERS =
  /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|is\.gd|ow\.ly|rebrand\.ly|shorturl\.at|rb\.gy|tiny\.cc)\//i;

const strip = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const collapse = (s) => strip(s).replace(/\s+/g, " ").trim();

function ipv4ToInt(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/** IPv4, IPv4/CIDR ou IPv6 (comparaison exacte). */
function isIpPattern(value) {
  const [addr, bits] = value.split("/");
  if (ipv4ToInt(addr) !== null) return bits === undefined || (/^\d{1,2}$/.test(bits) && Number(bits) <= 32);
  return bits === undefined && /^[0-9a-f:.]+$/i.test(addr) && addr.includes(":");
}

function ipMatches(ip, pattern) {
  const clean = String(ip || "").replace(/^::ffff:/i, "").toLowerCase();
  const [addr, bits] = pattern.split("/");
  if (bits === undefined) return clean === addr.toLowerCase();
  const a = ipv4ToInt(clean);
  const b = ipv4ToInt(addr);
  if (a === null || b === null) return false;
  const n = Number(bits);
  if (n === 0) return true;
  const mask = (0xffffffff << (32 - n)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

export function isIpBlocked(ip, settings) {
  if (!settings.blocklist.enabled || !ip) return false;
  return settings.blocklist.ips.some((p) => ipMatches(ip, p));
}

function emailDomain(email) {
  return String(email || "").toLowerCase().split("@").pop().trim();
}

const domainIn = (domain, list) => list.some((d) => domain === d || domain.endsWith("." + d));

function hasBlockedWord(text, words) {
  const hay = collapse(text);
  for (const w of words) {
    const needle = collapse(w);
    if (!needle) continue;
    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "u").test(hay)) return w;
  }
  return null;
}

/** Mémoire courte des messages déjà vus (texte identique répété). */
export function createSeenStore({ windowMs = 60 * 60 * 1000, max = 2000 } = {}) {
  const map = new Map();
  const hash = (text) => createHash("sha256").update(collapse(text)).digest("hex").slice(0, 24);
  const prune = (now) => {
    for (const [k, v] of map) if (now - v.first > windowMs) map.delete(k);
    while (map.size > max) map.delete(map.keys().next().value);
  };
  return {
    count(text, now = Date.now()) {
      prune(now);
      return map.get(hash(text))?.n ?? 0;
    },
    add(text, now = Date.now()) {
      prune(now);
      const k = hash(text);
      const cur = map.get(k);
      if (cur) cur.n += 1;
      else map.set(k, { n: 1, first: now });
    },
  };
}

const SEEN_REPEAT_LIMIT = 2; // le même texte reçu 2 fois est toléré, le 3e est du spam

/**
 * Analyse le contenu, les listes et les e-mails. Renvoie TOUTES les règles déclenchées
 * (le premier élément est utilisé comme raison principale).
 * @returns {{ reason: string, detail?: string }[]}
 */
export function scanContent(data, settings, { seen } = {}) {
  const hits = [];
  const message = String(data.message || "");
  const fields = [data.name, data.company, data.email, data.subject].map((v) => String(v || ""));

  const email = String(data.email || "").trim().toLowerCase();
  const domain = emailDomain(email);

  if (settings.blocklist.enabled) {
    if (email && settings.blocklist.emails.includes(email)) hits.push({ reason: "BLOCKED_EMAIL", detail: email });
    if (domain && domainIn(domain, settings.blocklist.domains)) hits.push({ reason: "BLOCKED_DOMAIN", detail: domain });
  }
  if (settings.disposable.enabled && domain && domainIn(domain, [...DISPOSABLE_DOMAINS])) {
    hits.push({ reason: "DISPOSABLE_EMAIL", detail: domain });
  }

  const c = settings.content;
  if (c.enabled) {
    if (c.detectHeaderInjection) {
      const inField = fields.some((f) => /[\r\n]/.test(f));
      const inBody = /(^|\n)\s*(bcc|cc|to|content-type|mime-version|content-transfer-encoding)\s*:/i.test(message);
      if (inField || inBody) hits.push({ reason: "HEADER_INJECTION" });
    }
    const links = message.match(/(?:https?:\/\/|www\.)\S+/gi) || [];
    if (links.length > c.maxLinks) hits.push({ reason: "TOO_MANY_LINKS", detail: `${links.length} liens` });

    const word = hasBlockedWord([message, data.name, data.company].join("\n"), c.blockedWords);
    if (word) hits.push({ reason: "BLOCKED_WORD", detail: word });

    if (c.detectRepeats) {
      if (/(.)\1{9,}/s.test(message)) hits.push({ reason: "REPEATED_CHARS" });
      const parts = message.split(/(?<=[.!?\n])\s+/).map((p) => collapse(p)).filter((p) => p.length >= 8);
      const freq = new Map();
      for (const p of parts) freq.set(p, (freq.get(p) || 0) + 1);
      if ([...freq.values()].some((n) => n >= 4)) hits.push({ reason: "REPEATED_TEXT", detail: "phrase répétée" });
      else if (seen && seen.count(message) >= SEEN_REPEAT_LIMIT) hits.push({ reason: "REPEATED_TEXT", detail: "message identique reçu plusieurs fois" });
    }

    if (c.detectSuspicious) {
      const all = [message, ...fields].join("\n");
      const noLatin = !/[a-zA-ZÀ-ÿ]{3,}/.test(message);
      let why = null;
      if (/[​-‏‪-‮⁠-⁩﻿]/.test(all)) why = "caractères invisibles";
      else if ((/[Ѐ-ӿ]{20,}/.test(message) || /[぀-ヿ㐀-鿿]{20,}/.test(message)) && noLatin) why = "bloc de caractères étrangers";
      else if (URL_SHORTENERS.test(message)) why = "lien raccourci";
      else if (/https?:\/\/[^\s/]*@/i.test(message)) why = "lien avec identifiant";
      else if (/https?:\/\/\d{1,3}(\.\d{1,3}){3}/i.test(message) || /https?:\/\/[^\s/]*xn--/i.test(message)) why = "lien vers une IP ou un domaine punycode";
      else if (/(javascript:|data:text\/html|<\s*script|<\s*iframe|\[url=)/i.test(message)) why = "code ou balise suspecte";
      if (why) hits.push({ reason: "SUSPICIOUS", detail: why });
    }
  }
  return hits;
}

/* ------------------------------------------------------------------ */
/* Jeton horodaté signé (HMAC)                                         */
/* ------------------------------------------------------------------ */

const b64u = (buf) => Buffer.from(buf).toString("base64url");

export function makeToken(secret, now = Date.now()) {
  const body = `${now.toString(36)}.${randomBytes(8).toString("hex")}`;
  const sig = createHmac("sha256", secret).update(body).digest();
  return `${body}.${b64u(sig).slice(0, 32)}`;
}

/** @returns {{ ok: boolean, reason?: string, issuedAt?: number, nonce?: string }} */
export function verifyToken(token, secret, now = Date.now(), maxAgeMs = 6 * 3600 * 1000) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return { ok: false, reason: "TOKEN_INVALID" };
  const [ts, nonce, sig] = parts;
  const expected = b64u(createHmac("sha256", secret).update(`${ts}.${nonce}`).digest()).slice(0, 32);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "TOKEN_INVALID" };
  const issuedAt = parseInt(ts, 36);
  if (!Number.isFinite(issuedAt) || issuedAt > now + 60_000) return { ok: false, reason: "TOKEN_INVALID" };
  if (now - issuedAt > maxAgeMs) return { ok: false, reason: "TOKEN_EXPIRED" };
  return { ok: true, issuedAt, nonce };
}

/* ------------------------------------------------------------------ */
/* Journal des blocages                                                */
/* ------------------------------------------------------------------ */

const KEEP_DAYS = 30;
const MAX_ROWS = 5000;

export function hashIp(ip, secret) {
  if (!ip) return "";
  return createHmac("sha256", secret).update(String(ip)).digest("hex").slice(0, 12);
}

export function purgeSpamLog(db, now = Date.now()) {
  const cutoff = new Date(now - KEEP_DAYS * 86400_000).toISOString();
  db.prepare("DELETE FROM spam_log WHERE created_at < ?").run(cutoff);
  db.prepare(
    "DELETE FROM spam_log WHERE id <= (SELECT id FROM spam_log ORDER BY id DESC LIMIT 1 OFFSET ?)",
  ).run(MAX_ROWS);
}

let inserts = 0;
export function logSpam(db, { reason, defense, ipHash, quarantined = false, now = Date.now() }) {
  db.prepare("INSERT INTO spam_log (created_at, reason, defense, ip_hash, quarantined) VALUES (?, ?, ?, ?, ?)").run(
    new Date(now).toISOString(),
    reason,
    defense || "",
    ipHash || "",
    quarantined ? 1 : 0,
  );
  if (++inserts % 100 === 1) purgeSpamLog(db, now);
}

const DEFENSE_OF = {
  BLOCKED_IP: "blocklist",
  BLOCKED_EMAIL: "blocklist",
  BLOCKED_DOMAIN: "blocklist",
  HONEYPOT: "honeypot",
  TOO_FAST: "minDelay",
  TOKEN_INVALID: "minDelay",
  TOKEN_EXPIRED: "minDelay",
  TOKEN_REUSED: "minDelay",
  TOKEN_MISSING: "minDelay",
  DISPOSABLE_EMAIL: "disposable",
  RATE_LIMIT: "rateLimit",
};
export const defenseOf = (reason) => DEFENSE_OF[reason] || "content";

export function getStats(db) {
  const since = (days) => new Date(Date.now() - days * 86400_000).toISOString();
  const byReason = (days) =>
    db
      .prepare("SELECT reason, COUNT(*) AS n FROM spam_log WHERE created_at >= ? GROUP BY reason ORDER BY n DESC")
      .all(since(days));
  const total = (days) => db.prepare("SELECT COUNT(*) AS n FROM spam_log WHERE created_at >= ?").get(since(days)).n;
  const quarantined = db
    .prepare("SELECT COUNT(*) AS n FROM spam_log WHERE created_at >= ? AND quarantined = 1")
    .get(since(30)).n;
  const recent = db
    .prepare("SELECT created_at, reason, defense, ip_hash, quarantined FROM spam_log ORDER BY id DESC LIMIT 20")
    .all()
    .map((r) => ({ at: r.created_at, reason: r.reason, defense: r.defense, ip: r.ip_hash, quarantined: r.quarantined === 1 }));
  return {
    days7: { total: total(7), byReason: byReason(7) },
    days30: { total: total(30), byReason: byReason(30), quarantined },
    recent,
    reasons: REASONS,
  };
}

/* ------------------------------------------------------------------ */
/* Garde du formulaire de contact                                      */
/* ------------------------------------------------------------------ */

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ clientIp: (req: any) => string, nodeEnv?: string, secret?: string }} opts
 */
export function createContactGuard(db, { clientIp, nodeEnv = "development", secret } = {}) {
  const key = secret || randomBytes(32).toString("hex"); // sans secret : jetons valables jusqu'au redémarrage
  const seen = createSeenStore();
  const usedNonces = new Map(); // nonce -> expiration
  const hits = new Map(); // ip -> horodatages (limite de débit)
  const logged = new Map();

  const ipHash = (ip) => hashIp(ip, key);

  function nonceUsed(nonce, now) {
    for (const [n, exp] of usedNonces) if (exp < now) usedNonces.delete(n);
    return usedNonces.has(nonce);
  }

  /** Remplace express-rate-limit : seuil et fenêtre lus dans les réglages. */
  function rateLimit(req, res, next) {
    const s = getSettings(db).rateLimit;
    if (!s.enabled) return next();
    const ip = clientIp(req) || req.ip || "unknown";
    const now = Date.now();
    const windowMs = s.windowMinutes * 60_000;
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= s.max) {
      hits.set(ip, list);
      try {
        // Un seul journal par IP et par fenêtre pour ne pas gonfler la table.
        if (!logged.has(ip) || now - logged.get(ip) > windowMs) {
          logged.set(ip, now);
          logSpam(db, { reason: "RATE_LIMIT", defense: "rateLimit", ipHash: ipHash(ip) });
        }
      } catch {
        /* journal indisponible : sans conséquence */
      }
      res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ ok: false, error: "RATE_LIMIT" });
    }
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
    return next();
  }

  /** GET /api/contact/token */
  function tokenHandler(_req, res) {
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, token: makeToken(key) });
  }

  /**
   * Décide du sort d'un message déjà validé par zod.
   * @returns {{ spam: false } | { spam: true, reason: string, defense: string, quarantine: boolean }}
   */
  function check(data, ip, { now = Date.now() } = {}) {
    const settings = getSettings(db);
    const verdict = (reason) => ({
      spam: true,
      reason,
      defense: defenseOf(reason),
      quarantine: settings.quarantine.enabled && !HARD_REASONS.has(reason),
    });

    if (isIpBlocked(ip, settings)) return verdict("BLOCKED_IP");
    if (settings.honeypot.enabled && data.website && String(data.website).trim() !== "") return verdict("HONEYPOT");

    let nonce = null;
    const d = settings.minDelay;
    if (d.enabled) {
      if (data.token) {
        const t = verifyToken(data.token, key, now, d.maxAgeMinutes * 60_000);
        if (!t.ok) return verdict(t.reason);
        if (nonceUsed(t.nonce, now)) return verdict("TOKEN_REUSED");
        if (now - t.issuedAt < d.seconds * 1000) return verdict("TOO_FAST");
        nonce = t;
      } else if (d.requireToken) {
        return verdict("TOKEN_MISSING");
      } else if (typeof data.startedAt === "number") {
        // Repli (anciens clients) : horloge du navigateur, non signée.
        const elapsed = now - data.startedAt;
        if (elapsed < d.seconds * 1000) return verdict("TOO_FAST");
        if (elapsed > d.maxAgeMinutes * 60_000) return verdict("TOKEN_EXPIRED");
      } else if (nodeEnv === "production") {
        return verdict("TOKEN_MISSING");
      }
    }

    const found = scanContent(data, settings, { seen });
    if (found.length) return verdict(found[0].reason);

    // Message accepté : on consomme le jeton et on mémorise le texte.
    if (nonce) usedNonces.set(nonce.nonce, nonce.issuedAt + d.maxAgeMinutes * 60_000);
    seen.add(String(data.message || ""), now);
    return { spam: false };
  }

  /** Journalise et, si demandé, enregistre le message avec le statut « spam » (sans e-mail ni quota). */
  function handleSpam(verdict, data, ip) {
    let leadId = null;
    if (verdict.quarantine) {
      try {
        const { id } = createLead(db, {
          name: String(data.name || "").replace(/[\r\n]+/g, " ").slice(0, 120),
          company: String(data.company || "").replace(/[\r\n]+/g, " ").slice(0, 160),
          email: String(data.email || "").replace(/[\r\n]+/g, " ").toLowerCase().slice(0, 160),
          subject: data.subject,
          message: String(data.message || ""),
          lang: data.lang || "FR",
        });
        db.prepare("UPDATE leads SET status = 'spam' WHERE id = ?").run(id);
        leadId = id;
      } catch (err) {
        console.error("[haythi-api] quarantine insert fail", err?.message || err);
      }
    }
    try {
      logSpam(db, {
        reason: verdict.reason,
        defense: verdict.defense,
        ipHash: ipHash(ip),
        quarantined: leadId !== null,
      });
    } catch (err) {
      console.error("[haythi-api] spam log fail", err?.message || err);
    }
    return leadId;
  }

  return { rateLimit, tokenHandler, check, handleSpam, seen };
}
