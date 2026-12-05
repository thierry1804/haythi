import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

import { createBackup, parseRetentionDays, pruneBackups, restoreBackup } from "../src/backup.js";
import { openDb } from "../src/db.js";
import { createLead } from "../src/leads.js";
import { recordVisit, recordVisitHit } from "../src/visits.js";

const CLI = fileURLToPath(new URL("../scripts/backup.js", import.meta.url));
const IMAGE = Buffer.from("fausse image de test");
const IMAGE_NAME = `${createHash("sha256").update(IMAGE).digest("hex")}.png`;
const VISITOR_IP = "203.0.113.77";
const PASSPHRASE = "phrase secrète de test";

let root;
let db;
let source;
let keys;
let counter = 0;

const freshDir = (label) => join(root, `${label}-${(counter += 1)}`);

before(async () => {
  root = await mkdtemp(join(tmpdir(), "haythi-backup-test-"));
  const data = join(root, "app", "data");
  source = {
    databasePath: join(data, "haythi.sqlite"),
    mediaDir: join(data, "media"),
    quotaPath: join(data, "quota.json"),
  };
  // La base reste ouverte, en WAL, avec des écritures non reportées dans le fichier principal.
  db = openDb(source.databasePath);
  db.pragma("wal_autocheckpoint = 0");
  createLead(db, {
    name: "Rabe",
    company: "",
    email: "rabe@example.mg",
    subject: "web-dev",
    message: "Un message de test.",
    lang: "FR",
  });
  recordVisit(db, { path: "/" });
  recordVisitHit(db, { ip: VISITOR_IP, path: "/" });
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', 'x')").run();
  db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('s1','u1','h','x','x')").run();
  await mkdir(source.mediaDir, { recursive: true });
  await writeFile(join(source.mediaDir, IMAGE_NAME), IMAGE);
  await writeFile(
    source.quotaPath,
    JSON.stringify({ dayCount: 4, byIp: { [VISITOR_IP]: {} }, byEmail: { "rabe@example.mg": {} } }),
  );
  keys = generateKeyPairSync("rsa", {
    modulusLength: 3072,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: PASSPHRASE },
  });
});

after(async () => {
  db.close();
  await rm(root, { recursive: true, force: true });
});

const count = (database, table) => database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

async function assertRestored(dir) {
  const copy = new Database(join(dir, "haythi.sqlite"), { readonly: true });
  try {
    assert.equal(count(copy, "leads"), 1);
    assert.equal(count(copy, "visits_daily"), 1);
    assert.equal(count(copy, "visit_hits"), 0);
    assert.equal(count(copy, "sessions"), 0);
  } finally {
    copy.close();
  }
  assert.deepEqual(await readFile(join(dir, "media", IMAGE_NAME)), IMAGE);
  const quota = JSON.parse(await readFile(join(dir, "quota.json"), "utf8"));
  assert.deepEqual(quota, { dayCount: 4, byIp: {}, byEmail: {} });
  assert.equal((await readFile(join(dir, "haythi.sqlite"))).includes(VISITOR_IP), false);
}

test("backup of a live WAL database restores, without visitor IPs or sessions", async () => {
  const backupDir = freshDir("out");
  const result = await createBackup({ ...source, backupDir });
  assert.deepEqual(result.warnings, []);
  assert.equal(result.encrypted, false);
  assert.deepEqual((await readdir(backupDir)).sort(), [result.name, `${result.name}.sha256`]);
  if (process.platform !== "win32") assert.equal((await stat(result.path)).mode & 0o777, 0o600);

  const target = freshDir("restore");
  await restoreBackup({ archivePath: result.path, targetDir: target });
  await assertRestored(target);
  // La base d'origine n'est pas modifiée.
  assert.equal(count(db, "visit_hits"), 1);
  assert.equal(count(db, "sessions"), 1);
});

test("encrypted backup needs the private key and detects tampering", async () => {
  const backupDir = freshDir("out");
  const result = await createBackup({ ...source, backupDir, publicKeyPem: keys.publicKey });
  assert.match(result.name, /\.tar\.gz\.enc$/);
  assert.equal((await readFile(result.path)).includes("rabe@example.mg"), false);
  assert.deepEqual((await readdir(backupDir)).sort(), [result.name, `${result.name}.sha256`]);

  const restore = (extra) => restoreBackup({ archivePath: result.path, targetDir: freshDir("restore"), ...extra });
  await assert.rejects(restore(), /clé privée/);
  await assert.rejects(restore({ privateKeyPem: keys.privateKey, passphrase: "mauvaise phrase" }));

  const target = freshDir("restore");
  await restoreBackup({ archivePath: result.path, targetDir: target, privateKeyPem: keys.privateKey, passphrase: PASSPHRASE });
  await assertRestored(target);

  const bytes = await readFile(result.path);
  bytes[bytes.length - 40] ^= 0xff;
  await writeFile(result.path, bytes);
  const good = { privateKeyPem: keys.privateKey, passphrase: PASSPHRASE };
  await assert.rejects(restore(good), /sha256/);
  await rm(`${result.path}.sha256`);
  const damaged = freshDir("restore");
  await assert.rejects(restoreBackup({ archivePath: result.path, targetDir: damaged, ...good }), /altérée/);
  assert.equal(existsSync(damaged), false);
});

test("a private key is refused for encryption and nothing is written in clear", async () => {
  const backupDir = freshDir("out");
  await assert.rejects(createBackup({ ...source, backupDir, publicKeyPem: keys.privateKey }), /clé publique/);
  assert.deepEqual(await readdir(backupDir), []);
});

test("restore refuses a non-empty destination", async () => {
  const backupDir = freshDir("out");
  const result = await createBackup({ ...source, backupDir });
  await assert.rejects(restoreBackup({ archivePath: result.path, targetDir: backupDir }), /pas vide/);
});

test("a corrupt database fails the backup and leaves no partial file", async () => {
  const broken = freshDir("broken");
  await mkdir(broken);
  const databasePath = join(broken, "haythi.sqlite");
  await writeFile(databasePath, "ceci n'est pas une base SQLite ".repeat(500));
  const backupDir = freshDir("out");
  await assert.rejects(createBackup({ ...source, databasePath, backupDir }));
  assert.deepEqual(await readdir(backupDir), []);
  const missing = join(broken, "absente.sqlite");
  await assert.rejects(createBackup({ ...source, databasePath: missing, backupDir }));
  assert.equal(existsSync(missing), false);
});

test("a media file that no longer matches its hash is reported", async () => {
  const mediaDir = freshDir("media");
  await mkdir(mediaDir);
  await writeFile(join(mediaDir, IMAGE_NAME), "contenu altéré");
  const result = await createBackup({ ...source, mediaDir, backupDir: freshDir("out") });
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /empreinte/);
  assert.ok(existsSync(result.path));
});

const NOW = new Date("2026-12-05T03:00:00Z");
const name = (daysAgo) =>
  `haythi-${new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString().replace(/[-:]|\.\d{3}/g, "")}.tar.gz`;

test("retention removes expired archives and stale temporary directories only", async () => {
  const dir = freshDir("prune");
  await mkdir(join(dir, ".tmp-old"), { recursive: true });
  await mkdir(join(dir, ".tmp-running"));
  const old = new Date(NOW.getTime() - 86_400_000);
  await utimes(join(dir, ".tmp-old"), old, old);
  await utimes(join(dir, ".tmp-running"), NOW, NOW);
  for (const file of [name(1), name(13), name(15), `${name(15)}.sha256`, "notes.txt"]) {
    await writeFile(join(dir, file), "x");
  }
  assert.deepEqual(await pruneBackups(dir, { retentionDays: 14, now: NOW }), [name(15)]);
  assert.deepEqual((await readdir(dir)).sort(), [".tmp-running", name(13), name(1), "notes.txt"].sort());
});

test("the latest archive outlives the retention during an outage but never 30 days", async () => {
  const dir = freshDir("prune");
  await mkdir(dir);
  await writeFile(join(dir, name(20)), "x");
  await writeFile(join(dir, name(21)), "x");
  assert.deepEqual(await pruneBackups(dir, { retentionDays: 14, now: NOW }), [name(21)]);
  const later = new Date(NOW.getTime() + 11 * 86_400_000);
  assert.deepEqual(await pruneBackups(dir, { retentionDays: 14, now: later }), [name(20)]);
});

test("retention setting is bounded to 30 days", () => {
  assert.equal(parseRetentionDays(undefined), 14);
  assert.equal(parseRetentionDays("30"), 30);
  for (const bad of ["0", "31", "1.5", "abc"]) assert.throws(() => parseRetentionDays(bad));
});

test("command line: run, verify, restore and failure exit codes", async () => {
  const app = resolve(source.databasePath, "..", "..");
  const backupDir = freshDir("cli");
  const env = {
    ...process.env,
    DATABASE_PATH: source.databasePath,
    BACKUP_DIR: backupDir,
    BACKUP_RETENTION_DAYS: "",
    BACKUP_PUBLIC_KEY_FILE: "",
    BACKUP_KEY_PASSPHRASE: "",
    JOURNAL_STREAM: "1:1",
  };
  const cli = (args, extra = {}) =>
    spawnSync(process.execPath, [CLI, ...args], { cwd: app, env: { ...env, ...extra }, encoding: "utf8" });

  const done = cli(["run"]);
  assert.equal(done.status, 0, done.stderr);
  const archive = join(backupDir, (await readdir(backupDir)).find((f) => f.endsWith(".tar.gz")));
  assert.equal(cli(["verify", archive]).status, 0);
  const target = freshDir("restore");
  assert.equal(cli(["restore", archive, target]).status, 0);
  await assertRestored(target);

  const noKey = cli(["run"], { BACKUP_PUBLIC_KEY_FILE: join(root, "absente.pem") });
  assert.equal(noKey.status, 1);
  assert.match(noKey.stderr, /^<3>\[haythi-backup\] ECHEC/m);
  const inside = cli(["run"], { BACKUP_DIR: join(app, "data", "backups") });
  assert.equal(inside.status, 1);
  assert.match(inside.stderr, /ne doit pas être sous/);
});
