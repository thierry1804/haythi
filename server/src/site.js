import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CONTENT_LANGS, getPublished } from "./content.js";
import { getSiteSettings } from "./features/siteSettings.js";

/**
 * Page d'accueil statique contenant le contenu publié, pour les robots.
 * Le rendu vient du bundle SSR produit par `npm run build` (server/render/) ;
 * un seul fichier est écrit, dans le dossier de données de l'API.
 */

const ROOT = '<div id="root"></div>';

// Visiteur ayant choisi l'anglais : ne pas lui montrer le HTML français avant le rendu client.
const SKIP_FOR_ENGLISH =
  "<script>try{if(localStorage.getItem('haythi-lang')==='EN')document.getElementById('root').textContent=''}catch(e){}</script>";

const buildMarker = (buildId) => `<!-- haythi-build:${buildId} -->`;

/** JSON inséré dans une balise <script> : aucun `<` ne doit survivre. */
const scriptJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

export const buildIdOf = (template) => createHash("sha256").update(template).digest("hex").slice(0, 16);

const SITE_URL = (process.env.SITE_URL || "https://haythi.mg").replace(/\/+$/, "");
const DEFAULT_OG_IMAGE = "/icon-512.png?v=2";

/** Échappement strict pour du texte ou une valeur d'attribut entre guillemets. */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);

const absolute = (ref, siteUrl) => (ref.startsWith("/") ? siteUrl + ref : ref);

// Balises remplacées par celles des réglages (tout le reste de l'en-tête est conservé).
const REPLACED_HEAD = [
  /<title>[\s\S]*?<\/title>\s*/g,
  /<meta\b[^>]*?\b(?:name|property)="(?:description|og:[^"]*|twitter:[^"]*)"[^>]*>\s*/g,
  /<link\b[^>]*?\brel="(?:canonical|alternate)"[^>]*>\s*/g,
];
const LD_JSON = /<script type="application\/ld\+json">([\s\S]*?)<\/script>\s*/g;

/** Données structurées : le JSON-LD du gabarit, complété par les réglages (si renseignés). */
function structuredData(original, settings, siteUrl) {
  let data;
  try {
    data = JSON.parse(original);
  } catch {
    data = null;
  }
  if (!data || typeof data !== "object") {
    data = {
      "@context": "https://schema.org",
      "@graph": [{ "@type": "Organization", "@id": `${siteUrl}/#organization`, url: `${siteUrl}/` }],
    };
  }
  const org = (data["@graph"] || []).find((n) => /Organization|ProfessionalService/.test(n?.["@type"]));
  if (!org) return data;
  const { company, contact, social, seo } = settings;
  if (company.name) org.name = company.name;
  if (company.email) {
    org.email = company.email;
    if (org.contactPoint) org.contactPoint.email = company.email;
  }
  if (seo.FR.description) org.description = seo.FR.description;
  if (seo.ogImage) org.image = absolute(seo.ogImage, siteUrl);
  if (contact.phone) org.telephone = contact.phone;
  const address = contact.address || company.address;
  if (address) org.address = { "@type": "PostalAddress", streetAddress: address.replace(/\s*\n\s*/g, ", ") };
  const sameAs = Object.values(social).filter(Boolean);
  if (sameAs.length) org.sameAs = sameAs;
  return data;
}

/** Remplace les balises SEO de l'en-tête par celles des réglages. Sans </head>, ne change rien. */
export function applySeo(head, settings, siteUrl = SITE_URL) {
  if (!settings || !head.includes("</head>")) return head;
  const { seo } = settings;
  let ld = "";
  let out = head.replace(LD_JSON, (_m, json) => {
    ld = json;
    return "";
  });
  for (const re of REPLACED_HEAD) out = out.replace(re, "");
  const url = `${siteUrl}/`;
  const custom = Boolean(seo.ogImage);
  const image = absolute(seo.ogImage || DEFAULT_OG_IMAGE, siteUrl);
  const meta = (attr, key, value) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
  const lines = [
    `<title>${escapeHtml(seo.FR.title)}</title>`,
    meta("name", "description", seo.FR.description),
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<link rel="alternate" hreflang="fr" href="${escapeHtml(url)}" />`,
    `<link rel="alternate" hreflang="en" href="${escapeHtml(url)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(url)}" />`,
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", settings.company.name || "HAYTHI"),
    meta("property", "og:locale", "fr_FR"),
    meta("property", "og:locale:alternate", "en_US"),
    meta("property", "og:url", url),
    meta("property", "og:title", seo.FR.title),
    meta("property", "og:description", seo.FR.description),
    meta("property", "og:image", image),
    ...(custom ? [] : [meta("property", "og:image:width", "512"), meta("property", "og:image:height", "512")]),
    meta("property", "og:image:alt", settings.company.name || "HAYTHI"),
    meta("name", "twitter:card", custom ? "summary_large_image" : "summary"),
    meta("name", "twitter:title", seo.FR.title),
    meta("name", "twitter:description", seo.FR.description),
    meta("name", "twitter:image", image),
    `<script type="application/ld+json">${scriptJson(structuredData(ld, settings, siteUrl))}</script>`,
  ];
  return out.replace("</head>", `    ${lines.join("\n    ")}\n  </head>`);
}

/**
 * @param {string} appHtml HTML déjà échappé par React
 * @param {object} [settings] réglages du site : met à jour l'en-tête SEO
 */
export function composePage(template, appHtml, pages, settings) {
  const parts = template.replace(/\s*<noscript>[\s\S]*?<\/noscript>/g, "").split(ROOT);
  if (parts.length !== 2) throw new Error(`template: exactly one ${ROOT} expected`);
  if (settings) parts[0] = applySeo(parts[0], settings);
  // Concaténation et non String.replace : le contenu peut contenir des motifs `$&`.
  return [
    parts[0],
    `<div id="root">${appHtml}</div>`,
    `\n    <script type="application/json" id="haythi-content">${scriptJson(pages)}</script>`,
    `\n    ${SKIP_FOR_ENGLISH}`,
    `\n    ${buildMarker(buildIdOf(template))}`,
    parts[1],
  ].join("");
}

function writeAtomic(dir, target, data) {
  mkdirSync(dir, { recursive: true, mode: 0o750 });
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, data, { mode: 0o640 });
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}

class SiteError extends Error {
  constructor(code, cause) {
    super(`${code}: ${cause?.message || cause || ""}`);
    this.code = code;
  }
}

function step(code, fn) {
  try {
    return fn();
  } catch (err) {
    throw new SiteError(code, err);
  }
}

/**
 * @param {object} opts
 * @param {string} opts.bundlePath bundle SSR : exporte `template` et `render(pages)`
 * @param {string} opts.outDir dossier du fichier généré
 * @param {string} [opts.publicIndexPath] index.html servi par le web (lecture seule) ;
 *   s'il diffère du build embarqué, la page générée référencerait un autre front.
 */
export function createSite({ bundlePath, outDir, publicIndexPath = "", log = console }) {
  const target = join(outDir, "index.html");
  let bundle;

  async function loadBundle() {
    try {
      bundle ??= await import(pathToFileURL(bundlePath).href);
    } catch (err) {
      throw new SiteError("bundle_unavailable", err);
    }
    if (typeof bundle.template !== "string" || typeof bundle.render !== "function") {
      throw new SiteError("bundle_unavailable", "invalid exports");
    }
    return bundle;
  }

  /**
   * Après un échec : l'ancienne page reste en place si elle vient du même build,
   * sinon elle est retirée et le site statique reprend la main.
   */
  function discardStale(keepBuildId) {
    try {
      if (keepBuildId && readFileSync(target, "utf8").includes(buildMarker(keepBuildId))) return;
      rmSync(target, { force: true });
    } catch (err) {
      if (err?.code !== "ENOENT") log.error("[haythi-api] site cleanup fail", err?.message || err);
    }
  }

  /**
   * Ne lève jamais : une publication reste acquise même si la page n'est pas régénérée.
   * @returns {Promise<{ ok: true, status: "generated" | "removed" } | { ok: false, error: string }>}
   */
  async function regenerate(db) {
    let buildId = null;
    try {
      const { template, render } = await loadBundle();
      if (publicIndexPath) {
        const served = step("build_mismatch", () => readFileSync(publicIndexPath, "utf8"));
        if (served !== template) throw new SiteError("build_mismatch", publicIndexPath);
      }
      buildId = buildIdOf(template);
      // Synchrone de la lecture à l'écriture : la dernière publication l'emporte.
      const pages = {};
      step("render_failed", () => {
        for (const lang of CONTENT_LANGS) {
          const published = getPublished(db, lang);
          if (published) pages[lang] = published.page;
        }
      });
      if (Object.keys(pages).length === 0) {
        step("write_failed", () => rmSync(target, { force: true }));
        return { ok: true, status: "removed" };
      }
      const settings = getSiteSettings(db);
      const html = step("render_failed", () => composePage(template, render(pages), pages, settings));
      step("write_failed", () => writeAtomic(outDir, target, html));
      return { ok: true, status: "generated" };
    } catch (err) {
      log.error("[haythi-api] site regeneration fail", err?.message || err);
      discardStale(buildId);
      return { ok: false, error: err instanceof SiteError ? err.code : "internal" };
    }
  }

  return { regenerate, target };
}
