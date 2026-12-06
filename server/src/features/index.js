import * as antispam from "./antispam.js";
import * as journal from "./journal.js";
import * as legal from "./legal.js";
import * as media from "./media.js";
import * as projects from "./projects.js";
import * as siteSettings from "./siteSettings.js";

/** Chaque fonctionnalité du back-office vit dans son fichier : schéma SQL + routes admin. */
export const features = [media, siteSettings, legal, antispam, journal, projects];
export const featureSchemas = features.map((f) => f.schema).filter(Boolean);
