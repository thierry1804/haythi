/**
 * Sauvegarde de la base, des images et de quota.json (docs/sauvegarde-restauration.md).
 *
 *   node scripts/backup.js run
 *   node scripts/backup.js verify  <archive> [--key privée.pem]
 *   node scripts/backup.js restore <archive> <dossier-neuf> [--key privée.pem]
 *   node scripts/backup.js keygen  <dossier>
 *
 * Phrase secrète de la clé privée : variable BACKUP_KEY_PASSPHRASE.
 * Codes de sortie : 0 succès, 1 échec, 2 archive créée mais avec avertissements.
 */
import "dotenv/config";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createBackup,
  DEFAULT_BACKUP_DIR,
  isInside,
  parseRetentionDays,
  restoreBackup,
  writeBackupStatus,
} from "../src/backup.js";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const journal = Boolean(process.env.JOURNAL_STREAM);

const info = (message) => console.log(`[haythi-backup] ${message}`);
// Préfixes <n> : priorité lue par journald (journalctl -p err).
const warn = (message) => console.error(`${journal ? "<4>" : ""}[haythi-backup] ATTENTION ${message}`);
const fail = (message) => console.error(`${journal ? "<3>" : ""}[haythi-backup] ECHEC ${message}`);

async function run() {
  const databasePath = resolve(process.cwd(), process.env.DATABASE_PATH || "data/haythi.sqlite");
  const backupDir = resolve(process.env.BACKUP_DIR || DEFAULT_BACKUP_DIR);
  for (const forbidden of [APP_DIR, dirname(databasePath), resolve("/var/www")]) {
    if (isInside(forbidden, backupDir)) {
      throw new Error(`BACKUP_DIR (${backupDir}) ne doit pas être sous ${forbidden}`);
    }
  }
  // Clé configurée mais illisible : échec, jamais de repli en clair.
  const keyFile = process.env.BACKUP_PUBLIC_KEY_FILE;
  const publicKeyPem = keyFile ? await readFile(keyFile, "utf8") : undefined;
  const retentionDays = parseRetentionDays(process.env.BACKUP_RETENTION_DAYS);

  // État lu par le back-office (API sans accès au dossier des archives) : n'empêche jamais la sauvegarde.
  const statusFile = resolve(process.env.BACKUP_STATUS_FILE || join(dirname(databasePath), "backup-status.json"));
  const base = { backupDir, retentionDays, encrypted: Boolean(publicKeyPem) };
  const writeStatus = (extra) =>
    writeBackupStatus(statusFile, { ...base, ...extra }).catch((err) => warn(`fichier d'état non écrit : ${err.message}`));
  await writeStatus({ running: true });

  let result;
  try {
    result = await createBackup({
      databasePath,
      mediaDir: join(dirname(databasePath), "media"),
      quotaPath: join(process.cwd(), "data", "quota.json"),
      backupDir,
      retentionDays,
      publicKeyPem,
    });
  } catch (err) {
    await writeStatus({ lastRun: { ok: false, message: err?.message || String(err) } });
    throw err;
  }
  await writeStatus({
    lastRun: { ok: true, message: `${result.name} (${result.size} octets)`, warnings: result.warnings.length },
  });
  info(
    `OK ${result.path} (${result.size} octets, ${result.mediaCount} image(s), ` +
      `${result.encrypted ? "chiffrée" : "non chiffrée"}, contrôle d'intégrité réussi)`,
  );
  info(`sha256 ${result.sha256}`);
  if (result.removed.length) info(`purge : ${result.removed.length} archive(s) expirée(s) supprimée(s)`);
  for (const message of result.warnings) warn(message);
  return result.warnings.length ? 2 : 0;
}

async function restore(archivePath, targetDir, keyPath) {
  const manifest = await restoreBackup({
    archivePath,
    targetDir,
    privateKeyPem: keyPath ? await readFile(keyPath, "utf8") : undefined,
    passphrase: process.env.BACKUP_KEY_PASSPHRASE,
  });
  return manifest;
}

async function verify(archivePath, keyPath) {
  const work = await mkdtemp(join(tmpdir(), "haythi-verify-"));
  try {
    const manifest = await restore(archivePath, join(work, "content"), keyPath);
    info(`OK archive du ${manifest.createdAt} : ${manifest.files.length} fichier(s), base intègre`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function keygen(outDir) {
  const dir = resolve(outDir);
  if (isInside(resolve(APP_DIR, ".."), dir)) {
    throw new Error("générer les clés hors du dépôt et hors du dossier de l'API");
  }
  const passphrase = process.env.BACKUP_KEY_PASSPHRASE || "";
  if (passphrase.length < 12) throw new Error("définir BACKUP_KEY_PASSPHRASE (12 caractères minimum)");
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase },
  });
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "backup-private.pem"), privateKey, { flag: "wx", mode: 0o600 });
  await writeFile(join(dir, "backup-public.pem"), publicKey, { flag: "wx", mode: 0o644 });
  info(`clés écrites dans ${dir}`);
  info("backup-public.pem va sur le serveur ; backup-private.pem et la phrase secrète n'y vont jamais");
}

async function main(argv) {
  const args = [...argv];
  let keyPath;
  const flag = args.indexOf("--key");
  if (flag !== -1) [, keyPath] = args.splice(flag, 2);
  const [command, first, second] = args;

  if (command === "run") return run();
  if (command === "verify" && first) return verify(first, keyPath);
  if (command === "keygen" && first) return keygen(first);
  if (command === "restore" && first && second) {
    const manifest = await restore(first, second, keyPath);
    info(`OK archive du ${manifest.createdAt} restaurée et vérifiée dans ${resolve(second)}`);
    return 0;
  }
  throw new Error("usage : backup.js run | verify <archive> | restore <archive> <dossier> | keygen <dossier>");
}

process.umask(0o077);
try {
  process.exitCode = (await main(process.argv.slice(2))) ?? 0;
} catch (err) {
  fail(err?.message || String(err));
  process.exitCode = 1;
}
