import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { writeBackupStatus } from "../src/backup.js";
import { openDb } from "../src/db.js";
import {
  auditCsv,
  csvCell,
  listAudit,
  logEvent,
  purgeAuditLog,
  readBackupStatus,
  redactDetail,
  register,
} from "../src/features/journal.js";

let dir, dataDir, db, token, prevSecret, server, base, serverB;
const rows = () => db.prepare("SELECT * FROM audit_log ORDER BY id").all();
const last = () => rows().at(-1);

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-journal-test-"));
  dataDir = join(dir, "data");
  await mkdir(dataDir);
  db = openDb(join(dataDir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(
    new Date().toISOString(),
  );
  token = auth.createSession(db, "u1");
  const app = express();
  app.locals.db = db;
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y", mediaDir: join(dataDir, "media") }));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}/api/admin`;
});

after(async () => {
  server?.close();
  serverB?.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

const authed = { cookie: () => `${auth.COOKIE_NAME}=${token}; haythi_csrf=c` };
const call = (path, { method = "GET", body, csrf = true, session = true, url = base } = {}) =>
  fetch(url + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(session ? { cookie: authed.cookie() } : {}),
      ...(csrf ? { "x-csrf-token": "c" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test("logEvent stores a clean, truncated, secret-free entry", () => {
  logEvent(db, { actor: "  a@haythi.mg\n", action: "Login Réussi!", detail: "ligne1\nligne2\u0007", ip: "1.2.3.4" });
  const r = last();
  assert.equal(r.actor, "a@haythi.mg");
  assert.equal(r.action, "login_r_ussi_");
  assert.equal(r.detail, "ligne1 ligne2");
  assert.equal(r.ip, "1.2.3.4");
  assert.match(r.created_at, /^\d{4}-\d\d-\d\dT/);

  logEvent(db, { action: "long", detail: "x ".repeat(500), actor: "y".repeat(500), ip: "z".repeat(200) });
  const long = last();
  assert.equal(long.detail.length, 300);
  assert.ok(long.detail.endsWith("…"));
  assert.equal(long.actor.length, 160);
  assert.equal(long.ip.length, 64);
});

test("logEvent masks passwords, TOTP, API keys and tokens but keeps ids", () => {
  const uuid = "3f2b8c1e-5d4a-4e6f-9a1b-0c2d3e4f5a6b";
  const sha = "a".repeat(64);
  for (const secret of [
    "password=Hunter2xyz",
    "mot de passe : Hunter2xyz",
    "totp 123456",
    "api key sk-ant-abcdefghijklmnopqrstuvwxyz",
    "re_AbCdEfGhIjKlMnOp12345",
    "token: abcdef",
    "Bearer eyJhbGciOiJIUzI1NiJ9abcdefghijklmnop.payload.signature",
    "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=",
  ]) {
    logEvent(db, { action: "t", detail: `avant ${secret} après` });
    const d = last().detail;
    assert.ok(d.includes("[masqué]"), `${secret} -> ${d}`);
    assert.ok(!/Hunter2|123456|abcdefghijkl|eyJhb|QUJDRU|AbCdEf|abcdef$/.test(d), d);
  }
  logEvent(db, { action: "t", detail: `message ${uuid} image ${sha}.jpg` });
  assert.equal(last().detail, `message ${uuid} image ${sha}.jpg`);

  assert.equal(redactDetail({ langue: "FR", password: "x", apiKey: "k", message: "bonjour" }), "langue=FR, password=[masqué], apiKey=[masqué], message=[masqué]");
});

test("logEvent never throws", () => {
  assert.doesNotThrow(() => logEvent(db, undefined));
  assert.doesNotThrow(() => logEvent(null, { action: "x" }));
  assert.doesNotThrow(() => logEvent({ prepare() { throw new Error("boom"); } }, { action: "x" }));
  const circular = {};
  circular.self = circular;
  assert.doesNotThrow(() => logEvent(db, { action: "x", detail: circular, actor: Symbol.iterator }));
  const closed = openDb(join(dir, "closed.sqlite"));
  closed.close();
  assert.doesNotThrow(() => logEvent(closed, { action: "x" }));
});

test("listAudit filters, searches and paginates with a cursor", () => {
  db.exec("DELETE FROM audit_log");
  for (let i = 1; i <= 25; i += 1) {
    logEvent(db, { actor: "a@haythi.mg", action: i % 5 === 0 ? "publish" : "login", detail: `n°${i} 100%_ok`, ip: "9.9.9.9" });
  }
  const p1 = listAudit(db, { limit: "10" });
  assert.equal(p1.entries.length, 10);
  assert.ok(p1.nextCursor);
  assert.ok(p1.entries[0].id > p1.entries[9].id);
  const p2 = listAudit(db, { limit: 10, cursor: Number(p1.nextCursor) });
  const p3 = listAudit(db, { limit: 10, cursor: Number(p2.nextCursor) });
  assert.equal(p3.entries.length, 5);
  assert.equal(p3.nextCursor, null);
  const ids = [...p1.entries, ...p2.entries, ...p3.entries].map((e) => e.id);
  assert.equal(new Set(ids).size, 25);

  assert.equal(listAudit(db, { action: "publish" }).entries.length, 5);
  assert.equal(listAudit(db, { action: "publish,login" }).entries.length, 25);
  assert.equal(listAudit(db, { action: "nope" }).entries.length, 0);
  assert.equal(listAudit(db, { q: "n°7 " }).entries.length, 1);
  assert.equal(listAudit(db, { q: "9.9.9" }).entries.length, 25);
  // Les jokers LIKE saisis sont littéraux.
  assert.equal(listAudit(db, { q: "%" }).entries.length, 25);
  assert.equal(listAudit(db, { q: "zz%zz" }).entries.length, 0);
  assert.equal(listAudit(db, { limit: 100000 }).entries.length, 25);
  assert.equal(listAudit(db, { limit: "abc" }).entries.length, 25);
});

test("CSV export neutralises formulas and quotes separators", () => {
  for (const f of ["=1+1", "+SUM(A1)", "-2", "@cmd", "\t=x"]) assert.ok(csvCell(f).startsWith("'"), f);
  assert.equal(csvCell("normal"), "normal");
  assert.equal(csvCell('a;"b"'), '"a;""b"""');
  assert.equal(csvCell("l1\nl2"), "l1 l2");

  db.exec("DELETE FROM audit_log");
  db.prepare("INSERT INTO audit_log (created_at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)").run(
    new Date().toISOString(),
    "=HYPERLINK(\"http://evil\")",
    "login_failed",
    "@SUM(1;2)",
    "1.1.1.1",
  );
  const csv = auditCsv(db);
  assert.ok(csv.startsWith("﻿date (UTC);acteur;action;détail;adresse IP\r\n"));
  const line = csv.split("\r\n")[1];
  assert.ok(line.includes(`;"'=HYPERLINK(""http://evil"")";`), line);
  assert.ok(line.includes(";'@SUM(1;2)") || line.includes(`;"'@SUM(1;2)"`), line);
});

test("purge removes entries older than 180 days only", () => {
  db.exec("DELETE FROM audit_log");
  const insert = db.prepare("INSERT INTO audit_log (created_at, action) VALUES (?, 'x')");
  const now = Date.now();
  insert.run(new Date(now - 181 * 86_400_000).toISOString());
  insert.run(new Date(now - 179 * 86_400_000).toISOString());
  insert.run(new Date(now).toISOString());
  assert.equal(purgeAuditLog(db, { now }), 1);
  assert.equal(rows().length, 2);
});

test("journal routes require a session and, for POST, CSRF", async () => {
  assert.equal((await call("/journal", { session: false })).status, 401);
  assert.equal((await call("/journal/export.csv", { session: false })).status, 401);
  assert.equal((await call("/backups", { session: false })).status, 401);
  assert.equal((await call("/backups/run", { method: "POST", session: false })).status, 401);
  assert.equal((await call("/backups/run", { method: "POST", csrf: false })).status, 403);
});

test("GET /journal paginates, filters and rejects a bad cursor; export is a CSV attachment", async () => {
  db.exec("DELETE FROM audit_log");
  for (let i = 0; i < 7; i += 1) logEvent(db, { actor: "a@haythi.mg", action: i < 2 ? "publish" : "login", detail: `d${i}` });
  const first = await (await call("/journal?limit=3")).json();
  assert.equal(first.entries.length, 3);
  assert.deepEqual(first.actions, ["login", "publish"]);
  assert.equal(first.retentionDays, 180);
  const second = await (await call(`/journal?limit=10&cursor=${first.nextCursor}`)).json();
  assert.equal(second.entries.length, 4);
  assert.equal(second.nextCursor, null);
  assert.equal((await (await call("/journal?action=publish")).json()).entries.length, 2);
  assert.equal((await call("/journal?cursor=abc")).status, 400);

  const csv = await call("/journal/export.csv?action=publish");
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.match(csv.headers.get("content-disposition"), /attachment; filename="journal-haythi-\d{4}-\d\d-\d\d\.csv"/);
  const text = await csv.text();
  assert.equal(text.split("\r\n").filter((l) => l.includes(";publish;")).length, 2);
});

test("admin actions are journalled without secrets: failed login, login, logout", async () => {
  db.exec("DELETE FROM audit_log");
  const res = await call("/login", { method: "POST", session: false, csrf: false, body: { email: "inconnu@x.mg", password: "SuperSecret99", totp: "654321" } });
  assert.equal(res.status, 401);
  const failed = last();
  assert.equal(failed.action, "login_failed");
  assert.equal(failed.actor, "inconnu@x.mg");
  assert.ok(!JSON.stringify(rows()).includes("SuperSecret99"));
  assert.ok(!JSON.stringify(rows()).includes("654321"));

  const long = "e".repeat(100) + "@x.mg";
  await call("/login", { method: "POST", session: false, csrf: false, body: { email: long, password: "p", totp: "" } });
  assert.equal(last().actor.length, 40);

  await call("/content/FR", { method: "PUT", body: { nope: true } });
  assert.equal(last().action, "login_failed");
});

// --- Sauvegardes ---------------------------------------------------------

test("backup status is unavailable without status file or directory", async () => {
  const status = await readBackupStatus({ statusFile: join(dir, "absent.json"), triggerFile: join(dir, "t") });
  assert.deepEqual(status, { available: false, pending: null, archives: [], count: 0, last: null });
  const res = await call("/backups");
  assert.equal((await res.json()).available, false);
  assert.equal((await call("/backups/run", { method: "POST" })).status, 503);
});

async function fakeArchive(backupDir, stamp, size, enc = true) {
  await writeFile(join(backupDir, `haythi-${stamp}.tar.gz${enc ? ".enc" : ""}`), Buffer.alloc(size));
}

test("backup status reads the status file written by the backup script", async () => {
  const backupDir = join(dir, "backups");
  await mkdir(backupDir);
  const now = new Date("2026-12-06T12:00:00Z");
  await fakeArchive(backupDir, "20261204T023000Z", 100);
  await fakeArchive(backupDir, "20261206T023000Z", 2048);
  await writeFile(join(backupDir, "secret-notes.txt"), "x");
  const statusFile = join(dataDir, "backup-status.json");
  await writeBackupStatus(statusFile, {
    backupDir,
    retentionDays: 14,
    encrypted: true,
    lastRun: { ok: true, message: "haythi-20261206T023000Z.tar.gz.enc", warnings: 1 },
    now,
  });
  assert.equal((await stat(statusFile)).isFile(), true);

  const status = await readBackupStatus({ statusFile, triggerFile: join(dataDir, "backup-trigger"), now: now.getTime() });
  assert.equal(status.available, true);
  assert.equal(status.count, 2);
  assert.equal(status.last.name, "haythi-20261206T023000Z.tar.gz.enc");
  assert.equal(status.last.size, 2048);
  assert.equal(status.last.at, "2026-12-06T02:30:00.000Z");
  assert.equal(status.encrypted, true);
  assert.equal(status.retentionDays, 14);
  assert.equal(status.stale, false);
  assert.deepEqual(status.lastRun, { ok: true, at: now.toISOString(), message: "haythi-20261206T023000Z.tar.gz.enc", warnings: 1 });
  assert.equal(status.pending, null);
  assert.ok(!JSON.stringify(status).includes(backupDir), "aucun chemin n'est exposé");
  assert.ok(!JSON.stringify(status).includes("secret-notes"));

  // Plus de 36 h : alerte.
  const late = await readBackupStatus({ statusFile, now: now.getTime() + 40 * 3_600_000 });
  assert.equal(late.stale, true);

  // Dernière exécution en échec : conservée avec son message, archives inchangées.
  await writeBackupStatus(statusFile, { backupDir, retentionDays: 14, encrypted: true, lastRun: { ok: false, message: "disque plein\n".repeat(100) }, now });
  const failed = await readBackupStatus({ statusFile, now: now.getTime() });
  assert.equal(failed.lastRun.ok, false);
  assert.ok(failed.lastRun.message.length <= 300);
  assert.equal(failed.count, 2);

  // En cours : visible, puis périmé s'il date de trop longtemps.
  await writeBackupStatus(statusFile, { backupDir, retentionDays: 14, encrypted: true, running: true, now });
  assert.ok((await readBackupStatus({ statusFile, now: now.getTime() + 60_000 })).running);
  assert.equal((await readBackupStatus({ statusFile, now: now.getTime() + 3_600_000 })).running, null);
  assert.equal((await readBackupStatus({ statusFile, now: now.getTime() })).lastRun.ok, false, "lastRun conservé pendant l'exécution");

  // Contenu du fichier d'état non fiable : noms invalides ignorés.
  await writeFile(statusFile, JSON.stringify({ archives: [{ name: "../../etc/passwd", size: 1 }, { name: "haythi-20261206T023000Z.tar.gz", size: 5, at: "2026-12-06T02:30:00.000Z" }], lastRun: "x" }));
  const hostile = await readBackupStatus({ statusFile, now: now.getTime() });
  assert.deepEqual(hostile.archives.map((a) => a.name), ["haythi-20261206T023000Z.tar.gz"]);
  assert.equal(hostile.encrypted, false);
  assert.equal(hostile.lastRun, null);
  await writeFile(statusFile, "pas du json");
  assert.equal((await readBackupStatus({ statusFile })).available, false);
});

test("backup status falls back to listing a readable directory (development)", async () => {
  const backupDir = join(dir, "backups");
  const status = await readBackupStatus({ backupDir, now: new Date("2026-12-06T12:00:00Z").getTime() });
  assert.equal(status.available, true);
  assert.equal(status.source, "directory");
  assert.equal(status.count, 2);
  assert.equal(status.lastRun, null);
});

test("POST /backups/run drops a trigger file and is rate limited (1 / 10 min)", async () => {
  const backupDir = join(dir, "backups");
  await writeBackupStatus(join(dataDir, "backup-status.json"), { backupDir, retentionDays: 14, encrypted: true, now: new Date() });
  const trigger = join(dataDir, "backup-trigger");
  assert.equal(existsSync(trigger), false);

  const first = await call("/backups/run", { method: "POST" });
  assert.equal(first.status, 202);
  assert.equal(existsSync(trigger), true);
  assert.equal((await stat(trigger)).size < 64, true);
  assert.equal(last().action, "backup_run");
  assert.equal(last().actor, "a@haythi.mg");

  const status = await (await call("/backups")).json();
  assert.ok(status.pending);
  assert.equal(status.pending.stuck, false);

  const second = await call("/backups/run", { method: "POST" });
  assert.equal(second.status, 429);
  assert.ok(Number(second.headers.get("retry-after")) > 0);
  assert.equal((await second.json()).error, "rate_limit");
});

test("rate limit expires, a pending trigger blocks, and the trigger is exclusive", async () => {
  const sub = await mkdtemp(join(tmpdir(), "haythi-journal-trigger-"));
  try {
    const statusFile = join(sub, "backup-status.json");
    const triggerFile = join(sub, "backup-trigger");
    await writeBackupStatus(statusFile, { backupDir: sub, retentionDays: 14, encrypted: false, now: new Date() });
    const router = express.Router();
    router.use((req, _res, next) => {
      req.admin = { email: "a@haythi.mg" };
      next();
    });
    register(router, { clientIp: () => "1.1.1.1", tooMany: { error: "rate_limit" } }, { statusFile, triggerFile, minIntervalMs: 150 });
    const app = express();
    app.locals.db = db;
    app.use(router);
    await new Promise((r) => (serverB = app.listen(0, "127.0.0.1", r)));
    const url = `http://127.0.0.1:${serverB.address().port}`;
    const post = () => fetch(`${url}/backups/run`, { method: "POST" });

    assert.equal((await post()).status, 202);
    assert.equal((await post()).status, 429);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await post()).status, 409, "déclencheur non consommé");
    await rm(triggerFile);
    assert.equal((await post()).status, 202);
  } finally {
    serverB?.close();
    await rm(sub, { recursive: true, force: true });
  }
});

test("a trigger nobody consumed is reported as stuck", async () => {
  const sub = await mkdtemp(join(tmpdir(), "haythi-journal-stuck-"));
  try {
    const statusFile = join(sub, "backup-status.json");
    const triggerFile = join(sub, "backup-trigger");
    await writeBackupStatus(statusFile, { backupDir: sub, retentionDays: 14, encrypted: false, now: new Date() });
    await writeFile(triggerFile, "x");
    const soon = await readBackupStatus({ statusFile, triggerFile });
    assert.equal(soon.pending.stuck, false);
    const later = await readBackupStatus({ statusFile, triggerFile, now: Date.now() + 10 * 60_000 });
    assert.equal(later.pending.stuck, true);
  } finally {
    await rm(sub, { recursive: true, force: true });
  }
});
