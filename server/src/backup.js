/**
 * Sauvegarde et restauration de la base SQLite, des images et de quota.json.
 * Procédure et choix de conservation : docs/sauvegarde-restauration.md.
 */
import { spawn } from "node:child_process";
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import {
  appendFile,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import Database from "better-sqlite3";

export const DEFAULT_BACKUP_DIR = "/var/backups/haythi";
export const DEFAULT_RETENTION_DAYS = 14;
/** Aucune archive ne dépasse la durée de conservation du journal des visites. */
export const MAX_RETENTION_DAYS = 30;

const DB_NAME = "haythi.sqlite";
const ARCHIVE = /^haythi-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.tar\.gz(\.enc)?$/;
const MEDIA_NAME = /^([a-f0-9]{64})\.(jpg|png|webp)$/;
const REQUIRED_TABLES = ["admin_user", "leads", "lead_events", "content_versions", "visits_daily"];
/** Jamais conservées dans une sauvegarde : IP des visiteurs et sessions ouvertes. */
const EXCLUDED_TABLES = ["visit_hits", "sessions"];
const TMP_PREFIX = ".tmp-";
const STALE_TMP_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

const MAGIC = Buffer.from("HAYTHIB1", "latin1");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const OAEP = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" };

export function parseRetentionDays(value) {
  if (value === undefined || value === "") return DEFAULT_RETENTION_DAYS;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_RETENTION_DAYS) {
    throw new Error(`BACKUP_RETENTION_DAYS doit être un entier de 1 à ${MAX_RETENTION_DAYS}`);
  }
  return n;
}

export function isInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

async function sha256File(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/**
 * tar du système, toujours via stdin/stdout : aucun chemin d'archive en argument
 * (GNU tar prend « C:\… » pour un hôte distant).
 */
async function runTar(args, { cwd, input, output }) {
  const child = spawn("tar", args, {
    cwd,
    stdio: [input ? "pipe" : "ignore", output ? "pipe" : "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  const exited = new Promise((done, fail) => {
    child.on("error", fail);
    child.on("close", done);
  });
  const [code, fed, drained] = await Promise.allSettled([
    exited,
    input ? pipeline(createReadStream(input), child.stdin) : null,
    output ? pipeline(child.stdout, createWriteStream(output, { mode: 0o600 })) : null,
  ]);
  if (code.status === "rejected") throw new Error(`tar introuvable : ${code.reason.message}`);
  if (code.value !== 0) throw new Error(`tar a échoué (code ${code.value}) : ${stderr.trim()}`);
  if (drained.status === "rejected") throw drained.reason;
  // tar peut fermer stdin avant la fin du bourrage : EPIPE sans conséquence s'il a réussi.
  if (fed.status === "rejected" && !["EPIPE", "EOF"].includes(fed.reason.code)) throw fed.reason;
}

/** Clé publique RSA. Une clé privée est refusée : elle ne doit pas être sur le serveur. */
export function loadPublicKey(pem) {
  if (String(pem).includes("PRIVATE KEY")) {
    throw new Error("la clé de chiffrement doit être la clé publique, jamais la clé privée");
  }
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 3072) {
    throw new Error("clé publique RSA de 3072 bits minimum attendue");
  }
  return key;
}

/** Format : MAGIC | longueur clé (2 o) | clé AES chiffrée RSA-OAEP | IV | AES-256-GCM | tag. */
export async function encryptFile(source, target, publicKey) {
  const key = randomBytes(32);
  const iv = randomBytes(IV_BYTES);
  const wrapped = publicEncrypt({ key: publicKey, ...OAEP }, key);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(wrapped.length);
  const header = Buffer.concat([MAGIC, length, wrapped, iv]);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  await writeFile(target, header, { flag: "wx", mode: 0o600 });
  await pipeline(createReadStream(source), cipher, createWriteStream(target, { flags: "a" }));
  await appendFile(target, cipher.getAuthTag());
}

export async function decryptFile(source, target, privatePem, passphrase) {
  const privateKey = createPrivateKey({ key: privatePem, passphrase });
  const { size } = await stat(source);
  const handle = await open(source, "r");
  let header;
  let wrapped;
  let iv;
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    const start = Buffer.alloc(MAGIC.length + 2);
    await handle.read(start, 0, start.length, 0);
    if (!start.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("ce n'est pas une archive chiffrée HAYTHI");
    const keyLength = start.readUInt16BE(MAGIC.length);
    header = Buffer.alloc(start.length + keyLength + IV_BYTES);
    if (size <= header.length + TAG_BYTES) throw new Error("archive chiffrée tronquée");
    await handle.read(header, 0, header.length, 0);
    wrapped = header.subarray(start.length, start.length + keyLength);
    iv = header.subarray(start.length + keyLength);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  const key = privateDecrypt({ key: privateKey, ...OAEP }, wrapped);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  try {
    await pipeline(
      createReadStream(source, { start: header.length, end: size - TAG_BYTES - 1 }),
      decipher,
      createWriteStream(target, { flags: "wx", mode: 0o600 }),
    );
  } catch (err) {
    await rm(target, { force: true });
    throw new Error(`déchiffrement impossible (archive altérée ?) : ${err.message}`);
  }
}

function integrityCheck(db) {
  const rows = db.pragma("integrity_check");
  if (rows.length !== 1 || rows[0].integrity_check !== "ok") {
    const detail = rows.slice(0, 5).map((r) => r.integrity_check).join("; ");
    throw new Error(`integrity_check SQLite en échec : ${detail}`);
  }
  const orphans = db.pragma("foreign_key_check");
  if (orphans.length) throw new Error(`foreign_key_check SQLite en échec : ${orphans.length} ligne(s)`);
}

const tableNames = (db) =>
  new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));

/** Copie cohérente par l'API de sauvegarde en ligne de SQLite, puis retrait des données éphémères. */
async function snapshotDatabase(sourcePath, targetPath) {
  const source = new Database(sourcePath, { fileMustExist: true });
  try {
    source.pragma("busy_timeout = 10000");
    // Toutes les pages en une passe : en WAL, les écritures de l'API ne sont pas bloquées.
    await source.backup(targetPath, { progress: () => 0x7fffffff });
  } finally {
    source.close();
  }
  await chmod(targetPath, 0o600);
  const copy = new Database(targetPath);
  try {
    integrityCheck(copy);
    // Fichier autonome, sans -wal ; VACUUM efface le contenu des pages libérées.
    copy.pragma("journal_mode = DELETE");
    copy.pragma("secure_delete = ON");
    const tables = tableNames(copy);
    for (const table of EXCLUDED_TABLES) {
      if (tables.has(table)) copy.exec(`DELETE FROM ${table}`);
    }
    copy.exec("VACUUM");
  } finally {
    copy.close();
  }
}

/** Compteurs d'envoi seuls : les clés par IP et par email sont des données personnelles. */
async function snapshotQuota(sourcePath, targetPath, warnings) {
  let raw;
  try {
    raw = await readFile(sourcePath, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw err;
  }
  let state;
  try {
    state = JSON.parse(raw);
  } catch {
    warnings.push("quota.json illisible (JSON invalide) : non sauvegardé");
    return false;
  }
  await writeFile(targetPath, `${JSON.stringify({ ...state, byIp: {}, byEmail: {} }, null, 2)}\n`, {
    mode: 0o600,
  });
  return true;
}

async function snapshotMedia(sourceDir, targetDir, warnings) {
  await mkdir(targetDir, { mode: 0o700 });
  let entries;
  try {
    entries = await readdir(sourceDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  const names = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      warnings.push(`media/${entry.name} ignoré (pas un fichier ordinaire)`);
      continue;
    }
    const target = join(targetDir, entry.name);
    const expected = MEDIA_NAME.exec(entry.name)?.[1];
    await copyFile(join(sourceDir, entry.name), target);
    if (expected && (await sha256File(target)) !== expected) {
      // Téléversement en cours : une seconde lecture suffit.
      await sleep(1000);
      await copyFile(join(sourceDir, entry.name), target);
      if ((await sha256File(target)) !== expected) {
        warnings.push(`media/${entry.name} : contenu différent de son empreinte (fichier corrompu ?)`);
      }
    }
    await chmod(target, 0o600);
    names.push(entry.name);
  }
  return names;
}

async function describe(dir, name) {
  const path = join(dir, name);
  return { path: name, size: (await stat(path)).size, sha256: await sha256File(path) };
}

async function listFiles(dir, prefix = "") {
  const found = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await listFiles(dir, name)));
    else found.push(name);
  }
  return found;
}

/** Contrôle un contenu extrait : manifeste, empreintes et intégrité SQLite. */
export async function verifyDirectory(dir) {
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  const present = new Set(await listFiles(dir));
  present.delete("manifest.json");
  for (const file of manifest.files) {
    if (!present.delete(file.path)) throw new Error(`fichier manquant dans l'archive : ${file.path}`);
    const actual = await describe(dir, file.path);
    if (actual.size !== file.size || actual.sha256 !== file.sha256) {
      throw new Error(`empreinte incorrecte : ${file.path}`);
    }
  }
  if (present.size) throw new Error(`fichiers hors manifeste : ${[...present].slice(0, 5).join(", ")}`);
  const db = new Database(join(dir, DB_NAME), { readonly: true, fileMustExist: true });
  try {
    integrityCheck(db);
    const tables = tableNames(db);
    const missing = REQUIRED_TABLES.filter((t) => !tables.has(t));
    if (missing.length) throw new Error(`tables absentes de la base : ${missing.join(", ")}`);
  } finally {
    db.close();
  }
  return manifest;
}

function archiveDate(name) {
  const m = ARCHIVE.exec(name);
  return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : null;
}

/**
 * Supprime les archives expirées et les restes d'exécutions interrompues.
 * La plus récente survit à la rétention configurée (panne prolongée), jamais à 30 jours.
 * @returns {Promise<string[]>} archives supprimées
 */
export async function pruneBackups(backupDir, { retentionDays = DEFAULT_RETENTION_DAYS, now = new Date() } = {}) {
  const entries = await readdir(backupDir);
  for (const name of entries.filter((n) => n.startsWith(TMP_PREFIX))) {
    const path = join(backupDir, name);
    const info = await stat(path).catch(() => null);
    if (info && now.getTime() - info.mtimeMs > STALE_TMP_MS) await rm(path, { recursive: true, force: true });
  }
  const archives = entries
    .map((name) => ({ name, at: archiveDate(name) }))
    .filter((a) => a.at !== null)
    .sort((a, b) => b.at - a.at);
  const removed = [];
  for (const [index, { name, at }] of archives.entries()) {
    const limit = index === 0 ? MAX_RETENTION_DAYS : retentionDays;
    if (now.getTime() - at <= limit * DAY_MS) continue;
    await rm(join(backupDir, name), { force: true });
    await rm(join(backupDir, `${name}.sha256`), { force: true });
    removed.push(name);
  }
  return removed;
}

/** Archives présentes (nom, taille, date lue dans le nom), la plus récente d'abord. */
export async function listArchives(backupDir) {
  const found = [];
  for (const name of await readdir(backupDir)) {
    const at = archiveDate(name);
    if (at === null) continue;
    const info = await stat(join(backupDir, name)).catch(() => null);
    if (info) found.push({ name, size: info.size, at: new Date(at).toISOString() });
  }
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Fichier d'état lu par l'API du back-office (qui n'a pas accès au dossier des archives) :
 * noms, tailles et dates seulement, jamais de contenu ni de chemin.
 * @param {string} statusFile
 * @param {{ backupDir: string, retentionDays: number, encrypted: boolean,
 *   running?: boolean, lastRun?: { ok: boolean, message?: string, warnings?: number }, now?: Date }} state
 */
export async function writeBackupStatus(statusFile, state) {
  const now = state.now ?? new Date();
  let previous = null;
  try {
    previous = JSON.parse(await readFile(statusFile, "utf8"));
  } catch {
    previous = null;
  }
  const archives = await listArchives(state.backupDir).catch(() => previous?.archives ?? []);
  const doc = {
    version: 1,
    writtenAt: now.toISOString(),
    retentionDays: state.retentionDays,
    encrypted: state.encrypted,
    running: state.running ? { startedAt: now.toISOString() } : null,
    lastRun: state.lastRun
      ? {
          ok: state.lastRun.ok,
          at: now.toISOString(),
          message: String(state.lastRun.message ?? "").replace(/\s+/g, " ").slice(0, 300),
          warnings: state.lastRun.warnings ?? 0,
        }
      : (previous?.lastRun ?? null),
    archives,
  };
  const tmp = `${statusFile}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify(doc, null, 2)}
`, { mode: 0o600 });
  await rename(tmp, statusFile);
}

async function buildArchive({ databasePath, mediaDir, quotaPath, backupDir, publicKey, now }, work) {
  const warnings = [];
  const content = join(work, "content");
  await mkdir(content, { mode: 0o700 });

  // La base d'abord : une image est écrite avant d'être référencée par le contenu.
  await snapshotDatabase(databasePath, join(content, DB_NAME));
  const media = await snapshotMedia(mediaDir, join(content, "media"), warnings);
  const hasQuota = await snapshotQuota(quotaPath, join(content, "quota.json"), warnings);

  const names = [DB_NAME, ...media.map((n) => `media/${n}`), ...(hasQuota ? ["quota.json"] : [])];
  const files = [];
  for (const name of names) files.push(await describe(content, name));
  const manifest = { format: 1, createdAt: now.toISOString(), excludedTables: EXCLUDED_TABLES, files };
  await writeFile(join(content, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });

  const plain = join(work, "archive.tar.gz");
  await runTar(["-czf", "-", "."], { cwd: content, output: plain });

  // Relecture de l'archive elle-même, avant chiffrement (le serveur ne peut pas déchiffrer).
  const check = join(work, "check");
  await mkdir(check, { mode: 0o700 });
  await runTar(["-xzf", "-"], { cwd: check, input: plain });
  await verifyDirectory(check);

  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const name = `haythi-${stamp}.tar.gz${publicKey ? ".enc" : ""}`;
  const target = join(backupDir, name);
  if (existsSync(target)) throw new Error(`l'archive ${name} existe déjà`);
  let finished = plain;
  if (publicKey) {
    finished = join(work, "archive.enc");
    await encryptFile(plain, finished, publicKey);
  }
  await chmod(finished, 0o600);
  const sha256 = await sha256File(finished);
  await writeFile(`${target}.sha256`, `${sha256}  ${name}\n`, { mode: 0o600 });
  await rename(finished, target);
  return { path: target, name, sha256, size: (await stat(target)).size, mediaCount: media.length, warnings };
}

/**
 * Crée, vérifie et (si une clé publique est fournie) chiffre une archive, puis purge.
 * La purge a lieu même si la sauvegarde échoue.
 */
export async function createBackup({
  databasePath,
  mediaDir,
  quotaPath,
  backupDir = DEFAULT_BACKUP_DIR,
  retentionDays = DEFAULT_RETENTION_DAYS,
  publicKeyPem,
  now = new Date(),
}) {
  await mkdir(backupDir, { recursive: true, mode: 0o700 });
  let result;
  let removed;
  try {
    const publicKey = publicKeyPem ? loadPublicKey(publicKeyPem) : null;
    const work = await mkdtemp(join(backupDir, TMP_PREFIX));
    try {
      result = await buildArchive({ databasePath, mediaDir, quotaPath, backupDir, publicKey, now }, work);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  } finally {
    removed = await pruneBackups(backupDir, { retentionDays, now });
  }
  return { ...result, encrypted: Boolean(publicKeyPem), removed };
}

/**
 * Déchiffre, extrait et vérifie une archive dans un dossier neuf. N'écrit jamais sur des données existantes.
 * @returns {Promise<object>} manifeste
 */
export async function restoreBackup({ archivePath, targetDir, privateKeyPem, passphrase }) {
  const archive = resolve(archivePath);
  const target = resolve(targetDir);
  if (existsSync(target) && (await readdir(target)).length) {
    throw new Error(`le dossier de destination n'est pas vide : ${target}`);
  }
  const sidecar = `${archive}.sha256`;
  if (existsSync(sidecar)) {
    const expected = (await readFile(sidecar, "utf8")).trim().split(/\s+/)[0];
    if ((await sha256File(archive)) !== expected) {
      throw new Error(`empreinte différente de ${basename(sidecar)} : archive altérée`);
    }
  }
  await mkdir(dirname(target), { recursive: true });
  const work = await mkdtemp(join(dirname(target), TMP_PREFIX));
  try {
    let plain = archive;
    if (archive.endsWith(".enc")) {
      if (!privateKeyPem) throw new Error("archive chiffrée : la clé privée est requise (--key)");
      plain = join(work, "archive.tar.gz");
      await decryptFile(archive, plain, privateKeyPem, passphrase);
    }
    const content = join(work, "content");
    await mkdir(content, { mode: 0o700 });
    await runTar(["-xzf", "-"], { cwd: content, input: plain });
    const manifest = await verifyDirectory(content);
    if (existsSync(target)) await rmdir(target);
    await rename(content, target);
    return manifest;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
