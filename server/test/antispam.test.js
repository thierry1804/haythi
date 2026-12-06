import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import {
  DEFAULT_SETTINGS,
  createContactGuard,
  getSettings,
  makeToken,
  parseSettings,
  saveSettings,
  scanContent,
  verifyToken,
} from "../src/spam.js";

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
let dir, db, token, prevSecret, server, base, guard;

const clone = (v) => JSON.parse(JSON.stringify(v));
const settingsWith = (patch) => {
  const s = clone(DEFAULT_SETTINGS);
  for (const [k, v] of Object.entries(patch)) Object.assign(s[k], v);
  return s;
};
const legit = {
  name: "Aina",
  company: "",
  email: "aina@exemple.mg",
  subject: "web-dev",
  message: "Bonjour, nous cherchons un partenaire pour refondre notre site vitrine.",
  website: "",
  lang: "FR",
};

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-antispam-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(new Date().toISOString());
  token = auth.createSession(db, "u1");
  guard = createContactGuard(db, { clientIp: () => "203.0.113.5", secret: "k" });

  const app = express();
  app.locals.db = db;
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y" }));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}/api/admin`;
});

after(async () => {
  server.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

const reset = () => db.prepare("DELETE FROM antispam_settings").run();
const call = (path, body, method = "POST", { csrf = true, cookie = true } = {}) =>
  fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c` } : {}),
      ...(csrf ? { "x-csrf-token": "c" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Jeton émis il y a `ageMs` millisecondes. */
const tokenAged = (ageMs) => makeToken("k", Date.now() - ageMs);
let n = 0;
const check = (data, patch = {}, opts) => {
  saveSettings(db, settingsWith(patch));
  // Texte distinct à chaque appel : sinon la détection de messages identiques se déclenche.
  return guard.check({ ...legit, message: `${legit.message} Réf. ${++n}.`, token: tokenAged(10_000), ...data }, "203.0.113.5", opts);
};

test("defaults are safe: honeypot, minimum delay and rate limit enabled", () => {
  reset();
  const s = getSettings(db);
  assert.equal(s.honeypot.enabled, true);
  assert.equal(s.minDelay.enabled, true);
  assert.equal(s.rateLimit.enabled, true);
  assert.equal(s.quarantine.enabled, false);
});

test("legitimate message is accepted", () => {
  assert.deepEqual(check({}), { spam: false });
});

test("honeypot filled is spam; disabled lets it pass", () => {
  assert.equal(check({ website: "http://bot.example" }).reason, "HONEYPOT");
  assert.equal(check({ website: "x", token: tokenAged(10_000) }, { honeypot: { enabled: false } }).spam, false);
});

test("form filled too fast is spam", () => {
  const v = check({ token: tokenAged(500) });
  assert.equal(v.reason, "TOO_FAST");
  assert.equal(v.defense, "minDelay");
});

test("forged, truncated and expired tokens are refused", () => {
  assert.equal(check({ token: "abc.def.ghi" }).reason, "TOKEN_INVALID");
  const good = tokenAged(10_000);
  assert.equal(check({ token: good.slice(0, -3) + "AAA" }).reason, "TOKEN_INVALID");
  assert.equal(check({ token: makeToken("autre-secret", Date.now() - 10_000) }).reason, "TOKEN_INVALID");
  assert.equal(check({ token: tokenAged(7 * 3600 * 1000) }).reason, "TOKEN_EXPIRED");
  assert.equal(verifyToken(makeToken("k", Date.now() + 3600_000), "k").ok, false);
});

test("a token is single use once the message was accepted", () => {
  const t = tokenAged(10_000);
  assert.equal(check({ token: t }).spam, false);
  assert.equal(check({ token: t }).reason, "TOKEN_REUSED");
});

test("missing token: legacy startedAt fallback, strict mode refuses", () => {
  const now = Date.now();
  assert.equal(check({ token: "", startedAt: now - 10_000 }, {}, { now }).spam, false);
  assert.equal(check({ token: "", startedAt: now - 100 }, {}, { now }).reason, "TOO_FAST");
  assert.equal(check({ token: "", startedAt: now - 10_000 }, { minDelay: { requireToken: true } }, { now }).reason, "TOKEN_MISSING");
});

test("too many links", () => {
  const msg = "Voir http://a.example http://b.example http://c.example pour détails";
  assert.equal(check({ message: msg }).reason, "TOO_MANY_LINKS");
  assert.equal(check({ message: msg, token: tokenAged(10_000) }, { content: { maxLinks: 5 } }).spam, false);
});

test("blocked word, accent and case insensitive, whole words only", () => {
  const s = { content: { blockedWords: ["Offre Spéciale"] } };
  assert.equal(check({ message: "Une OFFRE SPECIALE rien que pour vous !" }, s).reason, "BLOCKED_WORD");
  assert.equal(check({ message: "Les offres spéciales du mois dernier", token: tokenAged(10_000) }, s).spam, false);
});

test("blocked e-mail, domain (and sub-domains), and IP (CIDR)", () => {
  const bl = (o) => ({ blocklist: { enabled: true, emails: [], domains: [], ips: [], ...o } });
  assert.equal(check({ email: "Bot@Exemple.mg" }, bl({ emails: ["bot@exemple.mg"] })).reason, "BLOCKED_EMAIL");
  assert.equal(check({ email: "x@mail.spam.example", token: tokenAged(10_000) }, bl({ domains: ["spam.example"] })).reason, "BLOCKED_DOMAIN");
  assert.equal(check({ email: "x@notspam.example", token: tokenAged(10_000) }, bl({ domains: ["spam.example"] })).spam, false);
  assert.equal(check({}, bl({ ips: ["203.0.113.0/24"] })).reason, "BLOCKED_IP");
  assert.equal(check({ token: tokenAged(10_000) }, bl({ ips: ["198.51.100.7"] })).spam, false);
});

test("disposable e-mail domains", () => {
  assert.equal(check({ email: "x@mailinator.com" }, { disposable: { enabled: true } }).reason, "DISPOSABLE_EMAIL");
  assert.equal(check({ email: "x@mailinator.com", token: tokenAged(10_000) }).spam, false);
});

test("suspicious content, repeats and header injection", () => {
  assert.equal(check({ message: "Cliquez ici bit.ly/abc123 pour gagner beaucoup" }).reason, "SUSPICIOUS");
  assert.equal(check({ message: "Bonjour​ tout le monde ici présent", token: tokenAged(10_000) }).reason, "SUSPICIOUS");
  assert.equal(check({ message: "aaaaaaaaaaaaaaaaaaaa bonjour", token: tokenAged(10_000) }).reason, "REPEATED_CHARS");
  const loop = "Achetez maintenant notre produit. ".repeat(5);
  assert.equal(check({ message: loop, token: tokenAged(10_000) }).reason, "REPEATED_TEXT");
  assert.equal(check({ name: "Bob\r\nBcc: x@y.z", token: tokenAged(10_000) }).reason, "HEADER_INJECTION");
  assert.equal(check({ message: "Bonjour\nBcc: victime@x.mg\nsalut tout le monde", token: tokenAged(10_000) }).reason, "HEADER_INJECTION");
});

test("identical message sent three times is flagged", () => {
  const msg = "Message unique répété par un robot à plusieurs reprises.";
  assert.equal(check({ message: msg, token: tokenAged(10_000) }).spam, false);
  assert.equal(check({ message: msg, token: tokenAged(10_000) }).spam, false);
  assert.equal(check({ message: msg, token: tokenAged(10_000) }).reason, "REPEATED_TEXT");
});

test("quarantine keeps soft spam as a spam lead; hard spam stays dropped", () => {
  const verdict = check({ message: "Meilleur casino en ligne, venez jouer !" }, { quarantine: { enabled: true } });
  assert.equal(verdict.quarantine, true);
  const data = { ...legit, message: "Meilleur casino en ligne, venez jouer !" };
  const id = guard.handleSpam(verdict, data, "203.0.113.5");
  const lead = db.prepare("SELECT status, email_status FROM leads WHERE id = ?").get(id);
  assert.equal(lead.status, "spam");
  assert.equal(lead.email_status, null);
  const hard = check({ website: "bot" }, { quarantine: { enabled: true } });
  assert.equal(hard.quarantine, false);
  assert.equal(guard.handleSpam(hard, legit, "203.0.113.5"), null);
  const off = check({ message: "Meilleur casino en ligne !", token: tokenAged(10_000) });
  assert.equal(off.quarantine, false);
});

test("spam_log stores a truncated IP hash, never the raw IP or the message", () => {
  guard.handleSpam({ reason: "HONEYPOT", defense: "honeypot", quarantine: false }, legit, "203.0.113.5");
  const row = db.prepare("SELECT * FROM spam_log ORDER BY id DESC LIMIT 1").get();
  assert.equal(row.ip_hash.length, 12);
  assert.ok(!JSON.stringify(row).includes("203.0.113.5"));
  assert.ok(!JSON.stringify(row).includes("Bonjour"));
});

test("scanContent lists every triggered rule", () => {
  const hits = scanContent({ ...legit, email: "a@mailinator.com", message: "casino http://a.b http://c.d http://e.f" }, settingsWith({ disposable: { enabled: true } }));
  assert.deepEqual(hits.map((h) => h.reason).sort(), ["BLOCKED_WORD", "DISPOSABLE_EMAIL", "TOO_MANY_LINKS"]);
});

test("settings validation is strict", () => {
  assert.equal(parseSettings(clone(DEFAULT_SETTINGS)).ok, true);
  const extra = clone(DEFAULT_SETTINGS);
  extra.honeypot.foo = 1;
  assert.equal(parseSettings(extra).ok, false);
  assert.equal(parseSettings(settingsWith({ minDelay: { seconds: 0 } })).ok, false);
  assert.equal(parseSettings(settingsWith({ rateLimit: { max: 100000 } })).ok, false);
  assert.equal(parseSettings(settingsWith({ blocklist: { ips: ["pas-une-ip"] } })).ok, false);
  assert.equal(parseSettings(settingsWith({ blocklist: { domains: ["nope"] } })).ok, false);
  assert.equal(parseSettings(settingsWith({ blocklist: { emails: ["nope"] } })).ok, false);
  const { disposable: _d, ...missing } = clone(DEFAULT_SETTINGS);
  assert.equal(parseSettings(missing).ok, false);
  const norm = parseSettings(settingsWith({ blocklist: { domains: ["@Spam.EXAMPLE", "spam.example"] } }));
  assert.deepEqual(norm.settings.blocklist.domains, ["spam.example"]);
});

test("rate limit reads threshold from settings", () => {
  saveSettings(db, settingsWith({ rateLimit: { max: 2, windowMinutes: 5 } }));
  const g = createContactGuard(db, { clientIp: () => "198.51.100.9", secret: "k" });
  const run = () => {
    let out = { status: 200 };
    g.rateLimit({ ip: "x" }, { set() {}, status(c) { out.status = c; return { json() {} }; } }, () => {});
    return out.status;
  };
  assert.deepEqual([run(), run(), run()], [200, 200, 429]);
  saveSettings(db, settingsWith({ rateLimit: { enabled: false } }));
  assert.equal(run(), 200);
});

test("admin routes require a session and CSRF", async () => {
  assert.equal((await call("/antispam/settings", undefined, "GET", { cookie: false })).status, 401);
  assert.equal((await call("/antispam/stats", undefined, "GET", { cookie: false })).status, 401);
  assert.equal((await call("/antispam/settings", DEFAULT_SETTINGS, "PUT", { csrf: false })).status, 403);
  assert.equal((await call("/antispam/test", { message: "x" }, "POST", { csrf: false })).status, 403);
});

test("GET/PUT settings, invalid payload, stats and test routes", async () => {
  reset();
  let res = await call("/antispam/settings", undefined, "GET");
  assert.equal(res.status, 200);
  const { settings } = await res.json();
  assert.equal(settings.honeypot.enabled, true);

  const next = clone(settings);
  next.content.blockedWords = ["Promo Bizarre"];
  next.quarantine.enabled = true;
  res = await call("/antispam/settings", next, "PUT");
  assert.equal(res.status, 200);
  assert.deepEqual(getSettings(db).content.blockedWords, ["promo bizarre"]);

  res = await call("/antispam/settings", { ...next, minDelay: { ...next.minDelay, seconds: 999 } }, "PUT");
  assert.equal(res.status, 400);
  const bad = await res.json();
  assert.equal(bad.issues[0].path, "minDelay.seconds");
  assert.equal(getSettings(db).minDelay.seconds, 3);

  res = await call("/antispam/test", { message: "Une promo bizarre pour vous", email: "a@b.mg" });
  const t = await res.json();
  assert.equal(t.spam, true);
  assert.equal(t.hits[0].reason, "BLOCKED_WORD");
  const leadsBefore = db.prepare("SELECT COUNT(*) n FROM leads").get().n;
  res = await call("/antispam/test", { message: "Bonjour, un projet de site web." });
  assert.equal((await res.json()).spam, false);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM leads").get().n, leadsBefore);
  assert.equal((await call("/antispam/test", { message: "x", extra: 1 })).status, 400);

  res = await call("/antispam/stats", undefined, "GET");
  const stats = await res.json();
  assert.ok(stats.days30.total >= 1);
  assert.ok(Array.isArray(stats.recent));
  assert.ok(stats.reasons.HONEYPOT);
});

/* ---- Vrai handler POST /api/contact (processus séparé, sans Resend) ---- */

function freePort() {
  return new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

test("real /api/contact handler: spam gets a fake success, no lead, no mail; legit is processed", async (t) => {
  const port = await freePort();
  const workDir = await mkdtemp(join(tmpdir(), "haythi-antispam-e2e-"));
  const dbPath = join(workDir, "e2e.sqlite");
  const seed = openDb(dbPath);
  saveSettings(seed, settingsWith({ quarantine: { enabled: true } }));
  seed.close();
  const child = spawn(process.execPath, [join(SERVER_DIR, "src", "index.js")], {
    cwd: workDir,
    env: { ...process.env, NODE_ENV: "development", PORT: String(port), DATABASE_PATH: dbPath, SESSION_SECRET: "e2e", RESEND_API_KEY: "none", ADMIN_ORIGIN: "" },
    stdio: "ignore",
  });
  t.after(async () => {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url + "/healthz")).ok) break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const post = (body) =>
    fetch(url + "/api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const getToken = async () => (await (await fetch(url + "/api/contact/token")).json()).token;
  const leads = () => {
    const d = openDb(dbPath);
    const rows = d.prepare("SELECT status FROM leads").all();
    d.close();
    return rows.map((r) => r.status);
  };

  const tk = await getToken();
  assert.ok(tk);
  // Trop rapide : faux succès ; avec la quarantaine, gardé comme lead « spam »
  let res = await post({ ...legit, token: tk });
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(leads(), ["spam"]);
  // Honeypot : succès factice, aucun lead (jamais en quarantaine)
  res = await post({ ...legit, website: "bot", token: tk });
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(leads(), ["spam"]);
  // Jeton falsifié : jamais en quarantaine
  res = await post({ ...legit, token: "a.b.c" });
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(leads(), ["spam"]);
  // Contenu suspect en quarantaine : lead « spam », réponse identique
  await new Promise((r) => setTimeout(r, 3200));
  res = await post({ ...legit, message: "Meilleur casino en ligne, venez jouer !", token: tk });
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(leads(), ["spam", "spam"]);
  // Message légitime : traité (sans Resend configuré : SERVER_CONFIG, mais lead « new » créé)
  const tk2 = await getToken();
  await new Promise((r) => setTimeout(r, 3200));
  res = await post({ ...legit, token: tk2 });
  assert.equal(res.status, 500);
  assert.equal((await res.json()).error, "SERVER_CONFIG");
  assert.deepEqual(leads().sort(), ["new", "spam", "spam"]);
});
