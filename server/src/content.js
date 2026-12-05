import { randomUUID } from "node:crypto";
import { z } from "zod";

export const CONTENT_LANGS = ["FR", "EN"];

const line = z.string().max(200);
const text = z.string().max(2000);
const named = z.array(z.object({ name: line }).strict()).max(30);
const webUrl = z
  .string()
  .max(1000)
  .refine((v) => /^https:\/\/\S+$/.test(v) || /^\/(?!\/)\S*$/.test(v), "url");

function block(type, shape) {
  return z
    .object({ type: z.literal(type), props: z.object({ id: line.min(1), ...shape }).strict() })
    .strict();
}

const blocks = z.discriminatedUnion("type", [
  block("Hero", {
    badge: line, titleLead: line, titleAccent: line, body: text,
    ctaPrimary: line, ctaSecondary: line, highlight: line,
    telemetry: z.array(z.object({ text: line }).strict()).max(8),
  }),
  block("Stats", {
    items: z.array(z.object({ icon: line, value: line, label: line, status: line }).strict()).max(6),
  }),
  block("Services", {
    eyebrow: line, title: line, intro: text,
    webTitle: line, webText: text, webTags: named,
    auditTitle: line, auditText: text, auditBadge: line,
    archTitle: line, archText: text, archMetricLabel: line,
    archMetric: z.number().int().min(0).max(100),
    mgmtTitle: line, mgmtText: text, mgmtPoints: named,
  }),
  block("TechMarquee", { items: named }),
  block("Process", {
    title: line, accent: line,
    phases: z
      .array(z.object({ title: line, desc: text, tone: z.enum(["accent", "muted", "primary"]) }).strict())
      .max(8),
  }),
  block("Portfolio", {
    title: line, filterLabel: line, ctaLabel: line, quoteLabel: line, quote: text,
    projects: z
      .array(
        z
          .object({
            title: line, tone: z.enum(["primary", "tertiary"]), timestamp: line,
            image: webUrl, url: z.union([z.literal(""), webUrl]),
            badges: z.array(z.object({ label: line }).strict()).max(4),
            description: text, tags: named, status: line,
          })
          .strict(),
      )
      .max(24),
  }),
]);

export const pageSchema = z
  .object({ root: z.object({ props: z.object({}).strict() }).strict(), content: z.array(blocks).max(30) })
  .strict();

function latest(db, lang, state) {
  const row = db
    .prepare(
      "SELECT data_json, created_at FROM content_versions WHERE lang = ? AND state = ? ORDER BY rowid DESC LIMIT 1",
    )
    .get(lang, state);
  return row ? { page: JSON.parse(row.data_json), savedAt: row.created_at } : null;
}

function insert(db, lang, state, page) {
  db.prepare(
    "INSERT INTO content_versions (id, lang, state, data_json, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(randomUUID(), lang, state, JSON.stringify(page), new Date().toISOString());
}

export const getPublished = (db, lang) => latest(db, lang, "published");
export const getDraft = (db, lang) => latest(db, lang, "draft");

/** Un seul brouillon par langue. */
export function saveDraft(db, lang, page) {
  db.transaction(() => {
    db.prepare("DELETE FROM content_versions WHERE lang = ? AND state = 'draft'").run(lang);
    insert(db, lang, "draft", page);
  })();
}

/** Publie le brouillon ; les versions publiées précédentes sont conservées. */
export function publishDraft(db, lang) {
  return db.transaction(() => {
    const draft = getDraft(db, lang);
    if (!draft) return false;
    insert(db, lang, "published", draft.page);
    db.prepare("DELETE FROM content_versions WHERE lang = ? AND state = 'draft'").run(lang);
    return true;
  })();
}
