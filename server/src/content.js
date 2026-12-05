import { randomUUID } from "node:crypto";
import { z } from "zod";

export const CONTENT_LANGS = ["FR", "EN"];

const line = z.string().max(200);
const text = z.string().max(2000);
const named = z.array(z.object({ name: line }).strict()).max(30);
const webUrl = z
  .string()
  .max(1000)
  .refine((v) => /^https:\/\/\S+$/.test(v) || /^\/(?!\/)[^\s\\]*$/.test(v), "url");
// Liens du menu et du pied de page. « \ » est refusé : les navigateurs le lisent
// comme « / », donc « /\hôte » sortirait du site.
const link = z
  .string()
  .max(1000)
  .refine(
    (v) =>
      /^https:\/\/\S+$/.test(v) ||
      /^\/(?!\/)[^\s\\]*$/.test(v) ||
      /^#[A-Za-z][\w-]*$/.test(v) ||
      /^mailto:[^\s@<>"?]+@[^\s@<>"?]+(\?[^\s<>"]*)?$/.test(v),
    "link",
  );
const links = z.array(z.object({ label: line, href: link }).strict()).max(8);

function block(type, shape) {
  return z
    .object({ type: z.literal(type), props: z.object({ id: line.min(1), ...shape }).strict() })
    .strict();
}

const align = z.enum(["left", "center", "right"]);

/** Éléments libres : aucun HTML, uniquement des champs typés. */
const elements = [
  block("Heading", { text: line, level: z.enum(["h2", "h3"]), align }),
  block("Paragraph", { text, align }),
  block("Button", { label: line, href: link, variant: z.enum(["solid", "outline"]), align }),
  block("TextLink", { label: line, href: link, align }),
  block("Picture", { src: webUrl, alt: line }),
  block("Spacer", { size: z.enum(["small", "medium", "large"]) }),
];
const slot = (items) => z.array(z.discriminatedUnion("type", items)).max(40);
// Deux niveaux au plus : section > colonnes > éléments.
const columns = block("Columns", { left: slot(elements), right: slot(elements) });

/** Éléments des sections du site. Chaque zone liste ce qu'elle accepte. */
const tone = (...values) => z.enum(values);
const parts = {
  HeroBadge: block("HeroBadge", { text: line }),
  HeroTitle: block("HeroTitle", { lead: line, accent: line }),
  HeroText: block("HeroText", { text }),
  HeroButton: block("HeroButton", { label: line, href: link, variant: tone("solid", "outline") }),
  TelemetryLine: block("TelemetryLine", { text: line, tone: tone("plain", "accent") }),
  StatCard: block("StatCard", { icon: line, value: line, label: line, status: line }),
  Eyebrow: block("Eyebrow", { text: line }),
  SectionTitle: block("SectionTitle", { text: line }),
  SectionIntro: block("SectionIntro", { text }),
  CardTitle: block("CardTitle", { text: line }),
  CardText: block("CardText", { text }),
  Tag: block("Tag", { name: line }),
  CardBadge: block("CardBadge", { text: line }),
  Metric: block("Metric", { label: line, value: z.number().int().min(0).max(100) }),
  Point: block("Point", { name: line }),
  TechItem: block("TechItem", { name: line }),
  ProcessTitle: block("ProcessTitle", { title: line, accent: line }),
  PhaseCard: block("PhaseCard", { title: line, desc: text, tone: tone("accent", "muted", "primary") }),
  PortfolioTitle: block("PortfolioTitle", { text: line }),
  PortfolioLabel: block("PortfolioLabel", { text: line }),
  ProjectBadge: block("ProjectBadge", { label: line }),
  ProjectHeading: block("ProjectHeading", { title: line, timestamp: line }),
  ProjectText: block("ProjectText", { text }),
  ProjectTag: block("ProjectTag", { name: line }),
  ProjectStatus: block("ProjectStatus", { text: line }),
  ProjectLink: block("ProjectLink", { label: line, href: link }),
  Quote: block("Quote", { label: line, text }),
};
const only = (...names) => slot(names.map((name) => parts[name]));
const withFree = (...names) => slot([...names.map((name) => parts[name]), ...elements]);

parts.HeroActions = block("HeroActions", { buttons: only("HeroButton") });
parts.TagList = block("TagList", { tags: only("Tag") });
parts.PointList = block("PointList", { points: only("Point") });
parts.ProjectTags = block("ProjectTags", { tags: only("ProjectTag") });
parts.ProjectFooter = block("ProjectFooter", { items: only("ProjectStatus", "ProjectLink") });
parts.ServiceCard = block("ServiceCard", {
  width: tone("wide", "narrow"),
  accent: tone("tertiary", "primary"),
  icon: line,
  glow: tone("yes", "no"),
  body: withFree("CardTitle", "CardText", "TagList", "CardBadge", "Metric", "PointList"),
});
parts.ProjectCard = block("ProjectCard", {
  image: webUrl,
  alt: line,
  tone: tone("primary", "tertiary"),
  badges: only("ProjectBadge"),
  body: withFree("ProjectHeading", "ProjectText", "ProjectTags", "ProjectFooter"),
});

const sections = [
  block("HeroSection", {
    main: withFree("HeroBadge", "HeroTitle", "HeroText", "HeroActions"),
    telemetry: only("TelemetryLine"),
  }),
  block("StatsSection", { items: only("StatCard") }),
  block("ServicesSection", {
    header: withFree("Eyebrow", "SectionTitle", "SectionIntro"),
    cards: only("ServiceCard"),
  }),
  block("MarqueeSection", { items: only("TechItem") }),
  block("ProcessSection", { header: withFree("ProcessTitle"), phases: only("PhaseCard") }),
  block("PortfolioSection", {
    header: withFree("PortfolioTitle", "PortfolioLabel"),
    projects: only("ProjectCard"),
    after: withFree("Quote"),
  }),
];

const blocks = z.discriminatedUnion("type", [
  ...elements,
  columns,
  ...sections,
  // Un élément de section peut aussi être déposé directement sur la page.
  ...Object.values(parts),
  block("FreeSection", {
    background: z.enum(["surface", "low", "lowest"]),
    content: slot([...elements, columns]),
  }),
  // Anciennes sections d'un seul bloc : brouillons et versions déjà enregistrés.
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

const header = z
  .object({ brand: line, links, terminalLabel: line, ctaLabel: line, ctaHref: link })
  .strict();

const contact = z
  .object({
    titleLead: line, titleAccent: line, intro: text,
    // Les adresses « mailto: » et « tel: » sont construites par le site.
    email: z.string().max(200).email(), phone: line, location: line,
    terminalTitle: line,
    terminalLines: z
      .array(z.object({ text: line, tone: z.enum(["plain", "dim", "accent", "strong"]) }).strict())
      .max(8),
    nameLabel: line, namePlaceholder: line,
    companyLabel: line, companyPlaceholder: line,
    emailLabel: line, emailPlaceholder: line,
    subjectLabel: line, subjectPlaceholder: line,
    // Libellés seulement : les valeurs envoyées par le formulaire sont fixées dans le code.
    subjectWebDev: line, subjectArchitecture: line, subjectManagement: line,
    subjectConsulting: line, subjectTraining: line,
    messageLabel: line, messagePlaceholder: line,
    submitLabel: line,
  })
  .strict();

const footer = z.object({ brand: line, tagline: line, copyright: line, links }).strict();

// Facultatifs : les contenus publiés avant leur ajout restent valides, et le site
// affiche alors ceux de src/content/default.json.
const rootProps = z
  .object({ header: header.optional(), contact: contact.optional(), footer: footer.optional() })
  .strict();

export const pageSchema = z
  .object({ root: z.object({ props: rootProps }).strict(), content: z.array(blocks).max(40) })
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

export const VERSION_LIST_LIMIT = 20;

/** Versions publiées d'une langue, de la plus récente à la plus ancienne. */
export function listPublished(db, lang) {
  return db
    .prepare(
      "SELECT id, created_at AS publishedAt FROM content_versions WHERE lang = ? AND state = 'published' ORDER BY rowid DESC LIMIT ?",
    )
    .all(lang, VERSION_LIST_LIMIT);
}

/**
 * Copie une version publiée dans le brouillon (remplace celui-ci) ; ne publie rien.
 * @returns {{ page: object } | { error: "not_found" | "invalid_version" }}
 */
export function restoreToDraft(db, lang, id) {
  const row = db
    .prepare("SELECT data_json FROM content_versions WHERE id = ? AND lang = ? AND state = 'published'")
    .get(id, lang);
  if (!row) return { error: "not_found" };
  let data;
  try {
    data = JSON.parse(row.data_json);
  } catch {
    return { error: "invalid_version" };
  }
  const parsed = pageSchema.safeParse(data);
  if (!parsed.success) return { error: "invalid_version" };
  saveDraft(db, lang, parsed.data);
  return { page: parsed.data };
}
