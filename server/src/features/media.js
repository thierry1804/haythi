/**
 * Fonctionnalité back-office : Médiathèque.
 * Routes (montées sur /api/admin) : GET /media, GET /media/usage, DELETE /media/:name.
 * Le téléversement reste POST /media (adminRoutes.js).
 */
import { lstatSync, openSync, closeSync, readSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { logEvent } from "./journal.js";
import { MAX_MEDIA_BYTES, MAX_MEDIA_FILES } from "../media.js";

export const schema = "";

/** Même motif que saveImage : nom = sha256 + extension. */
const NAME = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const URL_RE = /\/api\/media\/([a-f0-9]{64}\.(?:jpg|png|webp))/g;
const LANGS = ["FR", "EN"];

function readHead(path, max) {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(max);
    const n = readSync(fd, buf, 0, max, 0);
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

/** Dimensions lues dans l'en-tête, sans dépendance. null si indéterminables. */
export function dimensions(path, ext) {
  try {
    if (ext === "png") {
      const b = readHead(path, 24);
      return b.length >= 24 ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null;
    }
    if (ext === "webp") {
      const b = readHead(path, 40);
      const kind = b.toString("latin1", 12, 16);
      if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (kind === "VP8L") {
        const v = b.readUInt32LE(21);
        return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
      }
      if (kind === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      return null;
    }
    const b = readHead(path, 128 * 1024);
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const m = b[i + 1];
      if (m === 0xff) {
        i++;
        continue;
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  } catch {
    /* fichier tronqué */
  }
  return null;
}

/** Parcourt un contenu et note, pour chaque image, la section et le champ qui la référencent. */
function collect(node, section, path, found) {
  if (typeof node === "string") {
    for (const m of node.matchAll(URL_RE)) found.push({ name: m[1], section, field: path });
  } else if (Array.isArray(node)) {
    node.forEach((v, i) => collect(v, section, `${path}[${i}]`, found));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) collect(v, section, path ? `${path}.${k}` : k, found);
  }
}

/** { [nom]: [{ lang, state, section, field }] } sur le brouillon et la version publiée courants. */
export function usageMap(db) {
  const out = {};
  const stmt = db.prepare(
    "SELECT data_json FROM content_versions WHERE lang = ? AND state = ? ORDER BY rowid DESC LIMIT 1",
  );
  for (const lang of LANGS) {
    for (const state of ["published", "draft"]) {
      const row = stmt.get(lang, state);
      if (!row) continue;
      let page;
      try {
        page = JSON.parse(row.data_json);
      } catch {
        continue;
      }
      const found = [];
      collect(page?.root, "Page", "root", found);
      (page?.content ?? []).forEach((c, i) => collect(c?.props, `${c?.type ?? "Section"} #${i + 1}`, "", found));
      const seen = new Set();
      for (const f of found) {
        const key = `${f.name}|${f.section}|${f.field}`;
        if (seen.has(key)) continue;
        seen.add(key);
        (out[f.name] ??= []).push({ lang, state, section: f.section, field: f.field });
      }
    }
  }
  // Image de partage des réseaux sociaux (réglages du site).
  try {
    const row = db.prepare("SELECT data FROM site_settings WHERE id = 1").get();
    const image = row ? JSON.parse(row.data)?.seo?.ogImage : "";
    const match = typeof image === "string" ? /\/api\/media\/([A-Za-z0-9._-]+)/.exec(image) : null;
    if (match) (out[match[1]] ??= []).push({ lang: "FR", state: "published", section: "Réglages du site", field: "seo.ogImage" });
  } catch {
    // Table absente ou JSON invalide : pas d'usage à signaler.
  }
  return out;
}

function listFiles(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!NAME.test(name)) continue;
    try {
      const st = lstatSync(join(dir, name));
      if (!st.isFile()) continue;
      const ext = name.slice(name.lastIndexOf(".") + 1);
      files.push({
        name,
        url: `/api/media/${name}`,
        size: st.size,
        modifiedAt: st.mtime.toISOString(),
        type: TYPES[ext],
        ...(dimensions(join(dir, name), ext) ?? { width: null, height: null }),
      });
    } catch {
      /* disparu entre-temps */
    }
  }
  return files;
}

/** @param {import('express').Router} router @param {{ mediaDir?: string }} ctx */
export function register(router, { mediaDir }) {
  const guard = (res) => {
    if (mediaDir) return true;
    res.status(500).json({ error: "server_config" });
    return false;
  };

  router.get("/media", (req, res) => {
    if (!guard(res)) return;
    const usage = usageMap(req.app.locals.db);
    const files = listFiles(mediaDir)
      .map((f) => ({ ...f, usageCount: usage[f.name]?.length ?? 0 }))
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    res.json({
      files,
      quota: {
        count: files.length,
        maxFiles: MAX_MEDIA_FILES,
        bytes: files.reduce((s, f) => s + f.size, 0),
        maxFileBytes: MAX_MEDIA_BYTES,
      },
    });
  });

  router.get("/media/usage", (req, res) => {
    res.json({ usage: usageMap(req.app.locals.db) });
  });

  router.delete("/media/:name", (req, res, next) => {
    try {
      if (!guard(res)) return;
      const { name } = req.params;
      if (!NAME.test(name)) return res.status(404).json({ error: "not_found" });
      const path = join(mediaDir, name);
      let st;
      try {
        st = lstatSync(path);
      } catch {
        return res.status(404).json({ error: "not_found" });
      }
      if (!st.isFile()) return res.status(404).json({ error: "not_found" });
      const uses = usageMap(req.app.locals.db)[name] ?? [];
      if (uses.length && req.query.force !== "1") {
        return res.status(409).json({ error: "in_use", usage: uses });
      }
      unlinkSync(path);
      logEvent(req.app.locals.db, {
        actor: req.admin?.email,
        action: "media.delete",
        detail: name,
        ip: req.ip,
      });
      res.json({ ok: true, name });
    } catch (err) {
      next(err);
    }
  });
}
