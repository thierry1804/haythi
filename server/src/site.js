import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CONTENT_LANGS, getPublished } from "./content.js";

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

/** @param {string} appHtml HTML déjà échappé par React */
export function composePage(template, appHtml, pages) {
  const parts = template.replace(/\s*<noscript>[\s\S]*?<\/noscript>/g, "").split(ROOT);
  if (parts.length !== 2) throw new Error(`template: exactly one ${ROOT} expected`);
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
      const html = step("render_failed", () => composePage(template, render(pages), pages));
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
