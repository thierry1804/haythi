import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
export const MAX_MEDIA_FILES = 500;

/** Nom attribué par le serveur : jamais celui fourni par le client. */
const NAME = /^[a-f0-9]{64}\.(jpg|png|webp)$/;

/** Type déduit du contenu. SVG et autres formats exécutables sont exclus. */
export function imageExtension(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") {
    return "webp";
  }
  return null;
}

/** @returns {{ url: string } | { error: string }} */
export function saveImage(dir, buf) {
  const ext = imageExtension(buf);
  if (!ext) return { error: "unsupported_type" };
  const name = `${createHash("sha256").update(buf).digest("hex")}.${ext}`;
  mkdirSync(dir, { recursive: true });
  const files = readdirSync(dir);
  if (!files.includes(name)) {
    if (files.length >= MAX_MEDIA_FILES) return { error: "media_full" };
    writeFileSync(join(dir, name), buf, { flag: "wx", mode: 0o640 });
  }
  return { url: `/api/media/${name}` };
}

/** Lecture publique des images téléversées. */
export function createMediaHandler(dir) {
  return (req, res) => {
    const { name } = req.params;
    const notFound = () => res.status(404).json({ ok: false, error: "NOT_FOUND" });
    if (!NAME.test(name)) return notFound();
    res.sendFile(
      name,
      {
        root: dir,
        immutable: true,
        maxAge: "365d",
        headers: { "X-Content-Type-Options": "nosniff" },
      },
      (err) => {
        if (err && !res.headersSent) notFound();
      },
    );
  };
}
